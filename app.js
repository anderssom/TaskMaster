'use strict';

// Endereços do projeto no Neon. Se trocar de projeto, atualize também o CSP do index.html.
const banco = criarBanco(
    'https://ep-restless-art-b6qhw1qn.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth',
    'https://ep-restless-art-b6qhw1qn.apirest.c-2.sa-east-1.aws.neon.tech/neondb/rest/v1'
);
const CHAVE_ABA = 'taskmaster.abaAtiva';
const FILTROS = {
    pendentes: ['Pendentes', (t) => !t.feita],
    feitas: ['Concluídas', (t) => t.feita]
};

let usuario = null;
let abas = [];
let tarefas = [];
let carregado = false;  // nunca grava nada se o carregamento falhou
let erroCarga = false;
let abaAtiva = localStorage.getItem(CHAVE_ABA);
let filtro = 'pendentes';
let editando = null;    // id da tarefa no formulário, ou null para criar
let itens = [];         // subtarefas no formulário
const abertas = new Set();

// ---------- utilidades ----------

const $ = (id) => document.getElementById(id);

// Cria elementos sem innerHTML: texto do usuário vira sempre texto, nunca HTML.
function el(tag, attrs = {}, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
    return e;
}
const icone = (classes) => el('i', { class: classes, 'aria-hidden': 'true' });
const botaoIcone = (rotulo, classes, acao, extra = 'hover:text-white') =>
    el('button', { type: 'button', title: rotulo, 'aria-label': rotulo, onclick: acao, class: `text-slate-400 ${extra} p-2 transition` }, icone(classes));

// Data do banco (UTC) no formato do campo datetime-local, na hora daqui.
const paraCampo = (iso) => iso ? new Date(new Date(iso) - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

function dizerQuando(iso) {
    const d = new Date(iso), hoje = new Date();
    const dias = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(hoje).setHours(0, 0, 0, 0)) / 86400000);
    const dia = { '-1': 'ontem', 0: 'hoje', 1: 'amanhã' }[dias]
        ?? d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: d.getFullYear() === hoje.getFullYear() ? undefined : 'numeric' });
    return `${dia} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

function mostrarStatus(texto, tipo, clicavel = false) {
    const s = $('sync-status');
    s.textContent = texto;
    s.className = 'text-[10px] font-medium text-left ' + { ok: 'text-emerald-400', aviso: 'text-amber-400', erro: 'text-rose-400 underline' }[tipo];
    s.disabled = !clicavel;
}

// ---------- gravação em fila ----------

let fila = Promise.resolve();
let pendentes = 0;

// As gravações vão uma de cada vez, na ordem em que aconteceram.
function gravar(descricao, operacao) {
    pendentes++;
    mostrarStatus('● Salvando...', 'aviso');
    fila = fila.then(async () => {
        try {
            const { error } = await operacao();
            if (error) throw error;
            if (--pendentes === 0 && carregado) mostrarStatus('● Sincronizado', 'ok');
        } catch (err) {
            pendentes--;
            carregado = false;   // a tela já não bate com o banco: trava até recarregar
            console.error(`Erro ao ${descricao}:`, err);
            mostrarStatus(`● Não consegui ${descricao}. Toque para recarregar`, 'erro', true);
        }
    });
    return fila;
}

function exigirCarregado() {
    if (carregado) return true;
    mostrarStatus('● Sem conexão com os dados. Toque para tentar de novo', 'erro', true);
    return false;
}

// ---------- carregamento ----------

async function carregar() {
    const dono = usuario?.id;
    if (!dono) return;
    carregado = false;
    erroCarga = false;
    mostrarStatus('● Conectando...', 'aviso');
    try {
        const [a, t] = await Promise.all([
            banco.de('abas').ler('id, nome, ordem').ordem('ordem'),
            banco.de('tarefas').ler('*').ordem('ordem')
        ]);
        if (a.error) throw a.error;
        if (t.error) throw t.error;
        let lista = a.data;
        if (!lista.length) {
            lista = [{ id: 'geral', nome: 'Geral', ordem: 1 }];
            const { error } = await banco.de('abas').criar(lista[0], 'ignorar');
            if (error) throw error;
        }
        if (usuario?.id !== dono) return;   // saiu ou trocou de conta no meio do caminho
        abas = lista;
        tarefas = t.data;
        carregado = true;
        mostrarStatus('● Sincronizado', 'ok');
    } catch (err) {
        if (err.status === 401) return aplicarUsuario(null);   // a sessão venceu
        console.error('Erro ao carregar:', err);
        erroCarga = true;
        mostrarStatus('● Erro de conexão. Toque para tentar de novo', 'erro', true);
    }
    renderizar();
}

// ---------- renderização ----------

function renderizar() {
    if (!carregado) {
        $('container-abas').replaceChildren();
        $('resumo').textContent = '';
        $('lista').replaceChildren(el('p', { class: 'py-8 text-center text-sm text-slate-400' },
            erroCarga ? 'Não foi possível carregar as tarefas. Toque no aviso do topo para tentar de novo.' : 'Carregando...'));
        return;
    }
    if (!abas.some((a) => a.id === abaAtiva)) abaAtiva = abas[0].id;
    localStorage.setItem(CHAVE_ABA, abaAtiva);
    renderizarAbas();
    renderizarFiltros();
    renderizarLista();
}

function renderizarAbas() {
    $('container-abas').replaceChildren(...abas.map((aba) => {
        const ativa = aba.id === abaAtiva;
        return el('div', { class: `flex items-center rounded-t-lg border-b-2 transition ${ativa ? 'bg-slate-900 border-indigo-500' : 'text-slate-400 hover:text-slate-200 border-transparent'}` },
            el('button', { type: 'button', class: 'px-3 py-2 text-sm font-medium whitespace-nowrap', 'aria-current': ativa ? 'page' : null, onclick: () => { abaAtiva = aba.id; limparFormulario(); renderizar(); } }, aba.nome),
            ativa && abas.length > 1 && botaoIcone(`Excluir aba ${aba.nome}`, 'fa-solid fa-xmark text-xs', () => deletarAba(aba.id), 'hover:text-red-400'));
    }));
}

function renderizarFiltros() {
    $('filtros').replaceChildren(...Object.entries(FILTROS).map(([id, [nome]]) => el('button', {
        type: 'button', 'aria-pressed': String(id === filtro), onclick: () => { filtro = id; renderizar(); },
        class: `px-2.5 py-1.5 rounded transition-colors ${id === filtro ? 'bg-indigo-600 font-medium' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`
    }, nome)));
}

const daAba = () => tarefas.filter((t) => t.aba_id === abaAtiva).sort((a, b) => a.ordem - b.ordem);

function renderizarLista() {
    const todas = daAba();
    const abertasAgora = todas.filter((t) => !t.feita).length;
    $('resumo').textContent = todas.length ? `${abertasAgora} de ${todas.length} a fazer` : '';
    const visiveis = todas.filter(FILTROS[filtro][1]);
    $('lista').replaceChildren(...(visiveis.length ? visiveis.map(linha)
        : [el('p', { class: 'py-8 text-center text-sm text-slate-400' }, filtro === 'feitas' ? 'Nenhuma tarefa concluída nesta aba.' : 'Nada pendente nesta aba.')]));
}

function linha(t) {
    const feitos = t.checklist.filter((i) => i.done).length;
    const aberta = abertas.has(t.id);
    const atrasada = t.quando && !t.feita && new Date(t.quando) < new Date();
    return el('article', { 'data-id': t.id, class: `flex items-start gap-2 py-3 ${editando === t.id ? 'bg-emerald-950/30 rounded-md' : ''}` },
        el('span', { class: 'puxador cursor-grab touch-none text-slate-500 hover:text-slate-300 px-1 py-0.5', title: 'Arraste para mudar a ordem' }, icone('fa-solid fa-grip-vertical')),
        el('input', { type: 'checkbox', class: 'marca mt-1', checked: t.feita, 'aria-label': `Concluir ${t.titulo}`, onchange: () => mudar(t, { feita: !t.feita }, 'marcar a tarefa') }),
        el('div', { class: 'min-w-0 flex-1' },
            el('p', { class: `text-sm font-medium break-words ${t.feita ? 'line-through text-slate-500' : ''}` }, t.titulo),
            t.quando && el('time', { datetime: t.quando, class: `block text-xs mt-0.5 ${atrasada ? 'text-rose-400' : t.feita ? 'text-slate-500' : 'text-indigo-300'}` },
                icone('fa-regular fa-calendar mr-1'), dizerQuando(t.quando), atrasada && ' (atrasada)'),
            t.descricao && el('p', { class: 'text-xs text-slate-400 mt-0.5 break-words whitespace-pre-line' }, t.descricao),
            t.checklist.length > 0 && el('button', { type: 'button', 'aria-expanded': String(aberta), class: 'mt-1 py-1 text-xs text-slate-400 hover:text-indigo-300', onclick: () => { aberta ? abertas.delete(t.id) : abertas.add(t.id); renderizarLista(); } },
                icone(`fa-solid ${aberta ? 'fa-chevron-down' : 'fa-chevron-right'} mr-1`), `${feitos}/${t.checklist.length} subtarefas`),
            aberta && el('div', { class: 'mt-1 pl-2 border-l-2 border-slate-800' }, t.checklist.map((item) =>
                el('label', { class: 'flex items-center gap-2 py-1 cursor-pointer' },
                    el('input', { type: 'checkbox', class: 'marca', checked: item.done, onchange: () => marcarItem(t, item.id) }),
                    el('span', { class: `text-xs break-words min-w-0 ${item.done ? 'line-through text-slate-500' : 'text-slate-300'}` }, item.text))))),
        el('div', { class: 'flex shrink-0' },
            botaoIcone('Editar tarefa', 'fa-solid fa-pen text-xs', () => editar(t), 'hover:text-emerald-400'),
            botaoIcone('Excluir tarefa', 'fa-solid fa-trash-can text-xs', () => deletar(t), 'hover:text-red-400')));
}

// ---------- tarefas ----------

function mudar(t, dados, descricao) {
    if (!exigirCarregado()) return renderizar();
    Object.assign(t, dados);
    renderizarLista();
    gravar(descricao, () => banco.de('tarefas').mudar(dados).igual('id', t.id));
}

// Marcar a última subtarefa conclui a tarefa; desmarcar uma reabre.
function marcarItem(t, id) {
    const checklist = t.checklist.map((i) => i.id === id ? { ...i, done: !i.done } : i);
    mudar(t, { checklist, feita: checklist.every((i) => i.done) }, 'marcar a subtarefa');
}

function deletar(t) {
    if (!exigirCarregado() || !confirm(`Excluir a tarefa "${t.titulo}"?`)) return;
    tarefas = tarefas.filter((x) => x.id !== t.id);
    if (editando === t.id) limparFormulario();
    renderizarLista();
    gravar('excluir a tarefa', () => banco.de('tarefas').apagar().igual('id', t.id));
}

function aoSoltar(evt) {
    const achar = (e) => e && tarefas.find((x) => x.id === e.dataset.id);
    const t = achar(evt.item), antes = achar(evt.item.previousElementSibling), depois = achar(evt.item.nextElementSibling);
    if (!t || evt.oldIndex === evt.newIndex) return;
    // Com um filtro ligado, encosta na vizinha visível sem pular as escondidas.
    const todas = daAba().filter((x) => x.id !== t.id);
    const i = antes ? todas.indexOf(antes) + 1 : todas.indexOf(depois);
    const a = todas[i - 1], b = todas[i];
    mudar(t, { ordem: a && b ? (a.ordem + b.ordem) / 2 : a ? a.ordem + 1 : b.ordem - 1 }, 'mudar a ordem');
}

// ---------- formulário ----------

function renderizarItens() {
    $('form-checklist').replaceChildren(...itens.map((item) => el('div', { class: 'flex items-center gap-1.5' },
        el('input', { type: 'checkbox', class: 'marca', checked: item.done, 'aria-label': 'Subtarefa concluída', onchange: (e) => { item.done = e.target.checked; } }),
        el('input', { type: 'text', class: 'campo py-1.5 text-xs', value: item.text, maxlength: '200', 'aria-label': 'Subtarefa', oninput: (e) => { item.text = e.target.value; } }),
        botaoIcone('Remover subtarefa', 'fa-solid fa-xmark text-xs', () => { itens = itens.filter((i) => i !== item); renderizarItens(); }, 'hover:text-red-400'))));
}

function modoFormulario(id) {
    editando = id;
    $('form-titulo').textContent = id ? 'Editando tarefa' : 'Nova tarefa';
    $('btn-salvar').textContent = id ? 'Salvar' : 'Adicionar tarefa';
    $('btn-cancelar').classList.toggle('hidden', !id);
    $('form-mais').open = itens.length > 0 || $('tarefa-descricao').value !== '';
    renderizarItens();
}

function limparFormulario() {
    $('form-tarefa').reset();
    itens = [];
    modoFormulario(null);
}

function editar(t) {
    $('tarefa-titulo').value = t.titulo;
    $('tarefa-descricao').value = t.descricao || '';
    $('tarefa-quando').value = paraCampo(t.quando);
    itens = structuredClone(t.checklist);
    modoFormulario(t.id);
    renderizarLista();
    $('form-tarefa').scrollIntoView({ block: 'start', behavior: 'smooth' });
    $('tarefa-titulo').focus({ preventScroll: true });
}

function salvarTarefa(e) {
    e.preventDefault();
    const titulo = $('tarefa-titulo').value.trim();
    if (!titulo || !exigirCarregado()) return;
    const quando = $('tarefa-quando').value;
    const dados = {
        titulo,
        descricao: $('tarefa-descricao').value.trim() || null,
        quando: quando ? new Date(quando).toISOString() : null,
        checklist: itens.map((i) => ({ ...i, text: i.text.trim() })).filter((i) => i.text)
    };
    const t = tarefas.find((x) => x.id === editando);
    if (t) {
        limparFormulario();
        return mudar(t, dados, 'salvar a tarefa');
    }
    const nova = { id: crypto.randomUUID(), aba_id: abaAtiva, feita: false, ordem: (daAba()[0]?.ordem ?? 1) - 1, ...dados };
    tarefas.push(nova);
    limparFormulario();
    filtro = 'pendentes';
    renderizar();
    gravar('criar a tarefa', () => banco.de('tarefas').criar(nova));
}

// ---------- abas ----------

function salvarAba(e) {
    e.preventDefault();
    const nome = $('aba-nome').value.trim();
    if (!nome || !exigirCarregado()) return;
    const nova = { id: 'aba_' + crypto.randomUUID(), nome, ordem: abas.at(-1).ordem + 1 };
    abas.push(nova);
    abaAtiva = nova.id;
    $('modal-aba').close();
    limparFormulario();
    renderizar();
    gravar('criar a aba', () => banco.de('abas').criar(nova));
}

function deletarAba(id) {
    const n = tarefas.filter((t) => t.aba_id === id).length;
    if (!exigirCarregado() || !confirm(n ? `Excluir esta aba e ${n} tarefa(s) dela?` : 'Excluir esta aba?')) return;
    abas = abas.filter((a) => a.id !== id);
    tarefas = tarefas.filter((t) => t.aba_id !== id);
    limparFormulario();
    renderizar();
    gravar('excluir a aba', () => banco.de('abas').apagar().igual('id', id));   // o banco apaga as tarefas dela
}

// ---------- login ----------

async function pedirCodigo(e) {
    e.preventDefault();
    const msg = $('login-msg');
    msg.textContent = 'Enviando...';
    try {
        await banco.pedirCodigo($('login-email').value.trim());
        msg.textContent = 'Pronto! Digite abaixo o código enviado para o seu e-mail.';
        $('form-codigo').classList.remove('hidden');
        $('login-codigo').focus();
    } catch (err) {
        msg.textContent = err.status === 429 ? 'Muitos pedidos. Espere um minuto e tente de novo.' : 'Não foi possível enviar: ' + err.message;
    }
}

async function entrarComCodigo(e) {
    e.preventDefault();
    try {
        aplicarUsuario(await banco.entrar($('login-email').value.trim(), $('login-codigo').value.trim()));
        $('form-codigo').reset();
        $('form-codigo').classList.add('hidden');
        $('login-msg').textContent = '';
    } catch (err) {
        $('login-msg').textContent = err.status ? 'Código inválido ou expirado.' : 'Sem conexão. Tente de novo.';
    }
}

async function sair() {
    try { await banco.sair(); aplicarUsuario(null); } catch { mostrarStatus('● Sem conexão: não consegui sair', 'erro'); }
}

// Descobre quem está logado. Sem conexão, mostra o app travado em vez de pedir login à toa.
async function iniciar() {
    if (usuario) return carregar();
    mostrarTela(true);   // o banco pode levar alguns segundos para acordar
    erroCarga = false;
    mostrarStatus('● Conectando...', 'aviso');
    renderizar();
    try {
        aplicarUsuario(await banco.usuario());
    } catch (err) {
        console.error('Erro ao verificar o login:', err);
        mostrarTela(true);
        erroCarga = true;
        mostrarStatus('● Sem conexão. Toque para tentar de novo', 'erro', true);
        renderizar();
    }
}

function mostrarTela(dentro) {
    for (const [id, mostrar] of [['tela-login', !dentro], ['app', dentro]]) {
        $(id).classList.toggle('hidden', !mostrar);
        $(id).classList.toggle('flex', mostrar);
    }
}

function aplicarUsuario(novo) {
    const mudou = novo?.id !== usuario?.id;
    usuario = novo;
    mostrarTela(!!usuario);
    if (!mudou) return;
    abas = []; tarefas = []; carregado = false;
    limparFormulario();
    renderizar();
    carregar();
}

// ---------- ligações ----------

$('form-tarefa').addEventListener('submit', salvarTarefa);
$('btn-cancelar').addEventListener('click', () => { limparFormulario(); renderizar(); });
$('btn-item').addEventListener('click', () => {
    itens.push({ id: crypto.randomUUID(), text: '', done: false });
    renderizarItens();
    $('form-checklist').lastElementChild.querySelector('[type=text]').focus();
});
$('btn-nova-aba').addEventListener('click', () => { if (exigirCarregado()) { $('form-aba').reset(); $('modal-aba').showModal(); } });
$('aba-cancelar').addEventListener('click', () => $('modal-aba').close());
$('form-aba').addEventListener('submit', salvarAba);
$('form-login').addEventListener('submit', pedirCodigo);
$('form-codigo').addEventListener('submit', entrarComCodigo);
$('btn-sair').addEventListener('click', sair);
$('sync-status').addEventListener('click', iniciar);
Sortable.create($('lista'), { handle: '.puxador', draggable: 'article', animation: 150, ghostClass: 'opacity-40', onEnd: aoSoltar });

// Ao voltar para o app, busca o que mudou em outros aparelhos (e o que o Zé criou).
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && carregado && pendentes === 0 && !editando) carregar();
});

iniciar();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
