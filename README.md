# EV Route Charger

[![CI](https://github.com/taylorhdrescher/ev-route-charger/actions/workflows/ci.yml/badge.svg)](https://github.com/taylorhdrescher/ev-route-charger/actions/workflows/ci.yml)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-f7df1e)
![Vite](https://img.shields.io/badge/Vite-8-646cff)
![PWA](https://img.shields.io/badge/PWA-offline-5a0fc8)
![Testes](https://img.shields.io/badge/testes-229-brightgreen)

**[▶ Abrir o app](https://taylorhdrescher.github.io/ev-route-charger/)** (funciona no celular e pode ser instalado na tela inicial)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)

App/site estilo Waze para carros elétricos: mapa, rota, cálculo de paradas por
autonomia, ETA, tempo de viagem + recarga e alertas (pardal, polícia, etc).

Projeto desenvolvido didaticamente, uma microetapa por vez.

![Mapa em tela cheia com a rota, o painel da viagem e o gráfico da bateria](docs/painel.jpg)

| No celular |  |
| --- | --- |
| ![Gaveta da viagem no celular com o gráfico da bateria e a linha do tempo](docs/celular.jpg) | **Visual de app de mapa:** mapa em tela cheia, tema escuro também nos mapas, painel em abas (Viagem, Postos, Carro, Alertas, Mais) e, no celular, uma gaveta que sobe de baixo com três alturas (arrastar ou tocar na alça). |

**Destaques**

- Origem e destino com **sugestões enquanto digita** (teclado: setas e Enter),
  rotas recentes, "Minha localização" e botão para **inverter** a viagem.
- **Gráfico da bateria ao longo da viagem**: mostra quanto de carga sobra em
  cada km, as paradas, a linha de reserva e onde a bateria acabaria se faltar
  parada. Passe o dedo/mouse para ver a carga em qualquer ponto.
- **Linha do tempo da viagem**: saída, cada parada (com que % você chega, tempo
  e custo de recarga, potência, conector) e a chegada.

- Plano de paradas de recarga calculado pela autonomia do carro, com a rota
  refeita passando pelos postos. Quando não há carregador perto do ponto
  ideal, a parada é antecipada pela rota até achar um, e as próximas são
  recalculadas a partir dali (nenhum trecho passa do alcance).
- Postos de recarga reais do OpenStreetMap, com filtros, busca e cache.
- Acompanhamento da viagem por GPS ou simulação, com aviso de bateria baixa.
- Funciona offline como app instalável (PWA).
- 229 testes automatizados rodando no CI (Node 22 e 24) a cada push.
- Segurança: todo texto vindo de serviços externos passa por `escapeHtml`
  antes de entrar na página (proteção contra XSS), e os dados salvos são
  validados ao carregar.

## Recursos

- Mapa Leaflet + OpenStreetMap, localização do usuário e postos de recarga
  (Overpass API) com filtros por potência/conector/gratuidade/24h, busca por
  nome/tarifa/horário/conectores (aceita vários termos), ordenação
  (distância/potência/nome/grátis/rota), deduplicação de postos e cache LRU de
  até 24 áreas por 5 min. Clicar no mapa permite definir o ponto como destino;
  origem e destino ficam marcados. O popup do posto tem "Traçar até aqui",
  links para OpenStreetMap e Google Maps e cópia das coordenadas.
- Rota com Leaflet Routing Machine/OSRM, instruções em pt-BR, resumo com
  distância, tempo de rota/total, ETA, maior trecho, consumo estimado, energia
  total, recarga total, desvio dos postos, bateria prevista na chegada e custo
  de recarga/total. A potência máxima de recarga limita o plano, o resumo pode
  ser copiado e avisos destacam trechos acima do alcance, bateria baixa,
  paradas sem posto e desvio total acima do limite.
- Planejamento de paradas de recarga pela autonomia e pelos percentuais de
  chegada/saída (até 12 paradas, limitado a 50); a rota é refeita passando pelos
  postos (desvio real). A lista mostra o km na rota e o desvio de cada posto, e
  o status resume filtros, postos rápidos/grátis/24h e avisos do plano.
- Acompanhamento de viagem por GPS ou simulação (1x/2x/4x, com pausa/retomada),
  com progresso, próxima parada, ETA até ela, velocidade média, tempo decorrido,
  recarga restante, bateria estimada (percentual + kWh restantes) e aviso
  (texto + voz opcional) de bateria abaixo do mínimo. Avisa se o GPS ficar sem
  atualizações por mais de 20 s e permite seguir a posição no mapa.
- Histórico das últimas 10 viagens concluídas (data/hora, distância, tempo,
  energia e custo), com totais agregados; tocar em uma viagem retraça a rota até
  o destino. Favoritos e histórico são saneados ao carregar, com deduplicação,
  limites e tratamento de `localStorage` indisponível.
- Alertas comunitários (pardal, polícia, acidente, radar, fiscalização,
  alagamento, obras e buraco) com expiração automática, prioridade, lista
  filtrável por tipo e ordenável por prioridade, recência ou distância, tempo
  restante, deduplicação de reportes próximos, estatísticas de expiração, raio
  de aviso ajustável, aviso por voz e bipe opcional. Sem GPS, o reporte usa o
  centro do mapa.
- Favoritos (mais recentes primeiro), rotas recentes e compartilhamento de rota
  por link com resumo — Web Share no celular, com cópia como alternativa.
- Filtros de postos persistentes (potência/conector/gratuidade/24h/ordenação),
  busca por nome, atualização forçada e limpeza do cache, e filtro "somente
  perto da rota".
- Backup/restauração (schema v3) de preferências, favoritos, alertas, rotas
  recentes, histórico, estado do mapa e tema em JSON, com nome datado, limite de
  2 MB, resumo do conteúdo, confirmação, importação por substituição e validação
  de versão; backups inválidos não apagam dados existentes. Inclui uso de
  armazenamento exibido na tela e botão para apagar todos os dados salvos.
- Mapa lembra o último centro/zoom; botão para centralizar na rota, escala,
  círculo de alcance útil opcional e indicador online/offline. Enter no campo
  de destino traça a rota; atalhos `/` (busca), `D` (destino), `?` (ajuda) e
  `Esc` (limpar rota); atalhos do PWA abrem rota/favoritos/alertas/histórico.
- Interface com tema claro/escuro persistido, toasts de feedback, estados de
  carregamento, ajuda de atalhos e foco visível.
- Acessibilidade e responsividade: link "Pular para o conteúdo", `<main>`
  focável, status de rota anunciado e focado após traçar, toast com
  `aria-atomic`, foco visível, respeito a `prefers-reduced-motion`, ajustes para
  telas pequenas e aviso `<noscript>`.
- PWA: app shell offline (mapa, postos, rotas e geocoding dependem de rede),
  service worker v6 com stale-while-revalidate para assets, caminhos relativos
  (funciona em subpastas), página offline como fallback, aviso de nova versão
  com botão "Atualizar agora" e botão "Instalar app" quando o navegador oferece
  a instalação.

## Stack

HTML, CSS e JavaScript (ES modules) + [Vite](https://vitejs.dev/). Sem
framework de UI. Testes com `node --test` (229 testes de lógica, dados e
markup).

## Como rodar

No Windows/PowerShell use `npm.cmd` (o `npm.ps1` pode ser bloqueado pela
execution policy):

```
npm.cmd install
npm.cmd run dev
```

Abra o endereço mostrado no terminal (por padrão http://localhost:5173).

## Scripts

```
npm.cmd test        # testes de lógica (node --test)
npm.cmd run build   # build de produção em dist/
npm.cmd run preview # serve o build
```

## Deploy

O workflow `.github/workflows/pages.yml` roda testes e build e publica `dist/`
no GitHub Pages. Primeiro habilite o Pages do repositório com a fonte "GitHub
Actions" e crie a variável `EVRC_PAGES_ENABLED=true`; sem isso o deploy fica
ignorado e o CI continua normal. A URL final aparece na aba Pages. O build usa
caminhos relativos (`base: "./"`), então o app funciona na raiz ou em subpasta.

## Estrutura

```
index.html            # mapa em tela cheia + painel em abas (gaveta no celular)
css/style.css         # temas escuro/claro, painel flutuante e gaveta
js/main.js            # orquestração da UI, rota, viagem e persistência
js/map.js             # inicialização do Leaflet e camadas
js/stations.js        # Overpass, filtros, busca e cache de postos
js/route.js           # rota (LRM/OSRM), carregado sob demanda
js/geocode.js         # Nominatim (busca) e Photon (sugestões ao digitar)
js/autocomplete.js    # campo com sugestões acessível (combobox)
js/journey.js         # perfil da bateria ao longo da viagem
js/batteryChart.js    # gráfico da bateria em SVG puro
js/ui.js              # abas, gaveta do celular e enquadramento do mapa
js/routeInfo.js       # popup seguro de paradas da rota
js/geo.js             # índice da rota, projeção, plano de paradas, trechos
js/plan.js            # próximas paradas, ETA, estatísticas e avisos do plano
js/trip.js            # GPS, progresso/desvio e simulação de viagem
js/tripMath.js        # matemática de simulação, velocidade e GPS parado
js/car.js             # carros, preferências, alcance total e alcance para planejar
js/storage.js         # leitura/escrita segura no localStorage
js/theme.js           # tema claro/escuro/automático persistido em JSON
js/alerts.js          # alertas comunitários, prioridade, voz e expiração
js/favorites.js       # destinos favoritos
js/session.js         # última rota e rotas recentes
js/share.js           # link compartilhável da rota
js/coords.js          # reconhecimento de coordenadas digitadas
js/history.js         # histórico de viagens concluídas
js/data.js            # exportar/importar dados e resumo do backup
js/utils.js           # distância, formatos, energia/tempo/custo
test/                 # testes (lógica, geo, postos, carro, plano, viagem,
                      # alertas, storage, tema, dados, share, utils, rota e markup)
public/               # manifest, service worker, offline.html e ícone
```

## Dados e privacidade

Tudo fica no `localStorage` do navegador, sem backend próprio:

- `evrc.prefs`: carro, bateria, percentuais de carga, preço do kWh, potência
  máxima de recarga, avisos (voz/bipe), velocidade da simulação e filtros.
- `evrc.favorites`: destinos favoritos.
- `evrc.alerts`: alertas ativos (expiram automaticamente).
- `evrc.alertMute`: horário até o qual os alertas ficam silenciados.
- `evrc.lastRoute`: última rota (para retomar).
- `evrc.recent`: até 5 rotas recentes.
- `evrc.trips`: até 10 viagens concluídas.
- `evrc.mapView`: último centro/zoom do mapa (também entra no backup).
- `evrc.theme`: preferência de tema claro/escuro/automático.

Use **Exportar/Importar** na seção Dados para backup e **Apagar todos os
dados** para limpar tudo. A localização só é usada no cliente para centralizar
o mapa, calcular distâncias e acompanhar a viagem.

O texto digitado em origem/destino é enviado ao Nominatim (busca) e ao
Photon (sugestões, a partir de 3 letras), junto com o centro aproximado do
mapa (4 casas decimais) para priorizar lugares da região. Coordenadas
digitadas são reconhecidas no próprio app, sem rede.

## Limitações

- Geolocalização exige contexto seguro (localhost ou HTTPS).
- Overpass/OSRM/Nominatim/Photon são serviços públicos e podem falhar ou demorar;
  há fallback de endpoints, prazo total de 20 s para postos (8 s por tentativa)
  e cache LRU de postos por 5 min (24 áreas).
- O plano de paradas é calculado sobre a rota base (origem → destino) e o
  desvio real é aplicado depois; em desvios grandes pode ficar otimista.
- Consumo e bateria usam eficiência média (kWh ÷ autonomia), não telemetria.
- A voz depende do SpeechSynthesis do navegador (qualidade varia).
- O chunk da rota (Leaflet Routing Machine) tem ~551 kB e é carregado só ao
  traçar rota.

## Licença

[MIT](LICENSE).
