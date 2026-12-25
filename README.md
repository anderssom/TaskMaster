# TaskMaster

Lista de tarefas com abas, subtarefas e dia marcado. Tem login, guarda os dados no Supabase e funciona como app no celular.

## Como implantar (ordem importa)

1. **Banco**: no SQL Editor do Supabase, rode `supabase/schema.sql`. Ele cria as tabelas e tranca a antiga `taskmaster_data`, que era aberta a qualquer pessoa.
2. **Login**: em *Authentication → URL Configuration*, coloque `https://anderssom.github.io/TaskMaster/` em *Site URL* e em *Redirect URLs*.
3. **Publicar**: faça push para a branch do GitHub Pages.
4. **Primeiro login**: abra o site e entre com seu e-mail.
5. **Tarefas antigas**: troque o e-mail em `supabase/migrar-dados-antigos.sql` e rode no SQL Editor.
6. **Fechar cadastro**: em *Authentication → Sign In / Providers*, desative *Allow new users to sign up*.
7. **Robô Zé (opcional)**: rode `supabase/ze.sql`. Ele só consegue criar tarefas.

## Desenvolvimento

```bash
npm install
npm run build   # copia as bibliotecas para assets/ e gera assets/styles.css
npm run dev     # serve em http://localhost:5173
```

Rode `npm run build` sempre que mudar classes do Tailwind e faça commit de `assets/`.
Se trocar de projeto Supabase, mude o endereço em `app.js` **e** no `Content-Security-Policy` do `index.html`.
Ao mudar arquivos do app, aumente a versão de `CACHE` em `sw.js`.
