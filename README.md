# Mapa de Rede Rodobras

Mapa interativo da infraestrutura de rede das unidades Rodobras. Cada unidade tem as suas plantas baixas. Sobre elas ficam marcados os pontos de rede (racks, switches, concentradores, APs), com fotos e o inventário de equipamentos, incluindo os itens dentro de cada rack.

**Stack:** HTML/CSS/JS puro · [Leaflet 1.9.4](https://leafletjs.com) (planta como imagem, `CRS.Simple`) · [Supabase](https://supabase.com) (Postgres, Auth, Storage e Realtime) · GitHub Pages.

## Funcionalidades

- Seletor de **unidades** (Balsas, Dourados, Mutum, Sidrolândia, Sinop…) com várias **plantas** por unidade
- **Pontos** no mapa com pinos por categoria: Rack, Switch, Concentrador, Access Point, Ponto de rede
- **Racks com itens** ordenados por posição (U): modelo, IP, portas/VLAN e observações
- **Fotos** por ponto (reduzidas para no máx. 2200 px antes do envio)
- Busca por nome, IP, modelo ou posição U
- Edição em tempo real entre usuários, login por e-mail e papéis (leitor, editor, admin)
- Tema claro/escuro e layout para celular

## Estrutura

```
index.html            página (login + app)
css/styles.css        estilos
js/config.js          URL e anon key do Supabase  ← editar
js/store.js           camada de dados (Supabase → interface do app)
js/app.js             interface: mapa, lista, ficha, edição
supabase/schema.sql   tabelas, RLS, bucket e realtime
scripts/seed.mjs      carga inicial (unidades, plantas de Balsas, pontos)
seed/                 dados e imagens da carga inicial
.github/workflows/    deploy no GitHub Pages
```

### Modelo de dados

```
unidades (id, nome, ordem)
plantas  (id, unidade_id → unidades, nome, arquivo, largura, altura, ordem)
pontos   (id, planta_id → plantas, titulo, categoria, local, descricao, x, y,
          equipamentos jsonb, fotos jsonb, atualizado_em, atualizado_por)
perfis   (user_id → auth.users, email, papel: leitor | editor | admin)
```

`equipamentos` é uma lista. Um item comum tem `{nome, tipo, modelo, ip, portas, obs}`. Um rack tem `{tipo: "Rack", nome, modelo, altura, obs, itens: [{u, nome, tipo, modelo, ip, portas, obs}]}`.

## Instalação

### 1. Supabase

1. Crie um projeto em <https://supabase.com> (o plano gratuito atende).
2. Em **SQL Editor**, cole e rode todo o arquivo `supabase/schema.sql`.
3. Em **Authentication › Providers**, mantenha **Email** habilitado. Em **Authentication › Sign In / Providers**, desative "Allow new users to sign up" para que só entre quem você convidar.
4. Em **Authentication › Users › Add user**, crie o seu usuário (e-mail e senha).

### 2. Carga inicial (opcional)

Envia as 4 plantas de Balsas e os pontos já cadastrados.

```bash
cp .env.example .env   # preencha SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e ADMIN_EMAIL
npm install
npm run seed
```

`ADMIN_EMAIL` promove o usuário criado no passo 1.4 a admin. Para fazer isso à mão:

```sql
update perfis set papel = 'admin' where email = 'voce@rodobras.com.br';
```

> A **service_role key** só existe no `.env`, que fica fora do git. Ela nunca vai para o navegador.

### 3. Front-end

Edite `js/config.js` com a **Project URL** e a **anon key** (Supabase › Project Settings › API) e rode localmente:

```bash
npm run dev   # http://localhost:5173
```

### 4. Publicação

- **GitHub Pages:** em *Settings › Pages › Source*, escolha **GitHub Actions**. O workflow publica a cada push na `main`. Em repositório **privado**, o Pages exige plano pago.
- **Alternativas gratuitas com repositório privado:** Cloudflare Pages, Netlify ou Vercel. Basta apontar para a raiz do repositório, sem comando de build.
- **Rede interna:** os arquivos são estáticos. Qualquer IIS, Nginx ou Apache serve.

Depois de publicar, adicione a URL do site em **Supabase › Authentication › URL Configuration › Site URL**.

## Papéis e permissões

| Papel  | Ver mapa | Editar pontos, plantas, unidades | Enviar fotos e plantas |
|--------|:-------:|:-------------------------------:|:---------------------:|
| leitor | ✓ | | |
| editor | ✓ | ✓ | ✓ |
| admin  | ✓ | ✓ | ✓ |

Todo usuário novo entra como **leitor**. Para promover:

```sql
update perfis set papel = 'editor' where email = 'tecnico@rodobras.com.br';
```

A segurança fica no banco (Row Level Security): mesmo quem alterar o JavaScript não consegue gravar sem o papel certo. O bucket `mapa` é privado e as imagens são servidas por URLs assinadas válidas por 24 h.

## Uso

1. Escolha a unidade no canto superior esquerdo.
2. **Nova planta** envia a imagem da planta baixa (PNG, JPG ou WebP).
3. **Novo ponto** cria um pino onde você clicar na planta. **Mover pinos** permite arrastar os pinos.
4. Na ficha do ponto: **Editar ponto** para cadastrar racks (**+ Rack**), itens dentro do rack (**+ Item no rack**) e equipamentos soltos (**+ Equipamento**).
5. A engrenagem ao lado das abas renomeia a planta, move para outra unidade ou exclui.

## Próximos passos

- Exibir quem fez a última alteração (`atualizado_por` já é gravado)
- Fotos por rack e por equipamento
- Exportar o inventário em CSV
- Ligações e uplinks entre pontos (topologia sobre a planta)
- Integração com o GLPI
