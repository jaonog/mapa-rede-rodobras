# Mapa de Rede Rodobras

Mapa interativo da infraestrutura de rede das unidades Rodobras. Sobre a planta baixa de cada unidade ficam marcados racks, switches, concentradores, APs e pontos de rede, com fotos, IPs e inventário dos equipamentos.

## Funcionalidades

- Unidades (Balsas, Dourados, Mutum, Sidrolândia, Sinop) com várias plantas cada
- Pontos no mapa por categoria: Rack, Switch, Concentrador, Access Point, Ponto de rede
- Racks com itens ordenados por posição U, que podem ser reordenados arrastando
- Dados do equipamento: modelo, IP, portas, VLAN, MAC, nº de série, patrimônio, instalação, garantia
- Fotos por ponto, rack, equipamento e item de rack
- Atalho para abrir ou copiar o IP do equipamento
- Busca e filtros de pendências: sem foto, sem IP, sem equipamentos, garantia vencendo
- Login com papéis (leitor, editor, admin) e edição em tempo real

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Front-end | HTML, CSS e JavaScript puro, sem build |
| Mapa | Leaflet 1.9 (planta como imagem, `CRS.Simple`) |
| Arrastar e soltar | SortableJS |
| Back-end atual | Supabase: PostgreSQL, Auth, Storage e Realtime |
| Hospedagem | Arquivos estáticos (GitHub Pages, Cloudflare Pages, IIS ou Nginx) |

## Estrutura

```
index.html            página (login + app)
css/styles.css        estilos
js/app.js             interface: mapa, lista, ficha, edição
js/store.js           camada de dados (único ponto de contato com o back-end)
js/config.js          URL e chave pública do back-end
supabase/schema.sql   tabelas, permissões (RLS), bucket de fotos
scripts/              seed.mjs (carga inicial), diagnostico.mjs (teste de login)
seed/                 dados e plantas iniciais de Balsas
```

## Modelo de dados

```
unidades (id, nome, ordem)
plantas  (id, unidade_id, nome, arquivo, largura, altura, ordem)
pontos   (id, planta_id, titulo, categoria, local, descricao, x, y,
          equipamentos jsonb, fotos jsonb, atualizado_em, atualizado_por)
perfis   (user_id, email, papel)
```

`equipamentos` guarda os racks e seus itens, cada um com seus campos e fotos. As imagens ficam num armazenamento de arquivos, e o banco guarda só o caminho delas.

## Executar na própria máquina

**Pré-requisitos:** [Node.js 20+](https://nodejs.org) e Git.

```bash
git clone https://github.com/<usuario>/mapa-rede-rodobras.git
cd mapa-rede-rodobras
npm install
npm run dev
```

Abra `http://localhost:5173` e entre com um usuário cadastrado no Supabase. Peça acesso ao administrador.

- **`js/config.js`:** precisa ter a URL do projeto e a chave **anon** (pública).
- **Carga inicial, só na primeira instalação:** copie `.env.example` para `.env`, preencha com a chave **service_role** e rode `npm run seed`. O `.env` nunca vai para o git.
- **Não consegue entrar?** Rode `npm run diagnostico`, que verifica o usuário, o papel e as chaves.
- **Não abra o `index.html` com duplo clique:** a página precisa ser servida pelo `npm run dev` ou por um servidor web.

## Migração para banco interno

O app foi separado para que a troca do Supabase afete **apenas `js/store.js`**. O restante do código chama só estas operações:

| Operação | Uso |
|---|---|
| `collection(t).onSnapshot(cb)` | lista unidades, plantas e pontos e avisa quando mudam |
| `doc("t/id").set / update / delete` | grava registros |
| `assets.upload / delete`, `url(id)` | envia, apaga e exibe imagens |
| `auth.entrar / sair / sessao / papel` | login e papel do usuário |

**Arquitetura interna sugerida**

| Item | Proposta |
|---|---|
| Banco | PostgreSQL interno, reaproveitando `supabase/schema.sql` sem as partes de `auth` e `storage` |
| API | Serviço leve (Node/Express ou PostgREST) com as rotas acima |
| Fotos e plantas | Pasta no servidor ou MinIO, com os mesmos caminhos de arquivo |
| Login | Active Directory via LDAP, mapeando grupos do AD para leitor, editor e admin |
| Tempo real | WebSocket ou SSE. Alternativa simples: recarregar os dados a cada 30 s |
| Hospedagem | Servidor da rede interna (IIS ou Nginx) servindo o front e a API |

**Passos**

1. Subir o PostgreSQL e criar as tabelas.
2. Exportar os dados e as imagens do Supabase e importar no servidor interno.
3. Criar a API e reescrever `js/store.js` mantendo as mesmas funções.
4. Trocar a URL em `js/config.js` e publicar.
