# TaskMaster

Lista de tarefas com abas, subtarefas e dia marcado. Tem login, guarda os dados no Neon e funciona como app no celular.

## Como implantar

1. **Projeto**: no Neon, crie um projeto e ligue *Auth* e *Data API* (sem as permissões automáticas para `authenticated`).
2. **Banco**: rode `banco/schema.sql` no SQL Editor.
3. **Endereço**: em *Auth → Domains*, adicione `https://anderssom.github.io`.
4. **Conta**: crie a sua em *Auth → Users* e registre-a como dona: `insert into privado.donos select id::text from neon_auth."user" where email = 'SEU_EMAIL';`.
   Só quem está em `privado.donos` consegue guardar dados. Desligue o cadastro e o login por senha.
5. **Publicar**: faça push para a branch do GitHub Pages.
6. **Robô Zé (opcional)**: rode `banco/ze.sql`. Ele só consegue criar tarefas.

## Desenvolvimento

```bash
npm install
npm run build   # copia as bibliotecas para assets/ e gera assets/styles.css
npm run dev     # serve em http://localhost:5173
```

Rode `npm run build` sempre que mudar classes do Tailwind e faça commit de `assets/`.
Se trocar de projeto no Neon, mude os endereços em `app.js` **e** no `Content-Security-Policy` do `index.html`.
Ao mudar arquivos do app, aumente a versão de `CACHE` em `sw.js`.
