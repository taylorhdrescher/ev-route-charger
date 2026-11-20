# PROGRESSO - EV Route Charger

## Descrição do projeto
App/site estilo Waze voltado para carros elétricos. Traça rota, calcula paradas
necessárias com base na autonomia do carro, considera tempo de viagem + recarga,
recalcula a rota ao desviar, mostra ETA e alertas Waze-like (pardal, polícia, etc).

## Tecnologias escolhidas
- HTML / CSS / JavaScript (Vanilla)
- Leaflet + OpenStreetMap (mapa)
- Overpass API (postos de recarga reais)
- Leaflet Routing Machine (rota, distância, tempo)
- Geolocation API (posição atual + recálculo)
- Vite (ambiente de desenvolvimento)

## Justificativas
- Gratuitos, simples, bem documentados e adequados para aprendizado.
- Leaflet + OSM não exigem chave/cartão.
- Overpass traz postos reais do OpenStreetMap.
- Routing Machine entrega rota e ETA (base para calcular paradas).
- Geolocation permite seguir o usuário e recalcular.
- Vite dá dev rápido com hot reload, fácil de testar no celular.

## Estrutura de arquivos
ev-route-charger/
- index.html            -> estrutura da página (topbar, painel, mapa)
- css/style.css         -> estilos
- js/main.js            -> ponto de entrada (une tudo)
- js/map.js             -> lógica do mapa (Leaflet)
- js/stations.js        -> busca de postos (Overpass)
- js/route.js           -> rota (Leaflet Routing Machine) + geocoding
- js/utils.js           -> distância, formato (km/tempo/R$), energia/recarga, custo
- js/geo.js             -> índice da rota + projeção do ponto no traçado
- js/trip.js            -> acompanhamento da viagem (GPS + progresso + desvio)
- js/alerts.js          -> alertas (pardal, polícia...) + localStorage
- js/favorites.js       -> rotas favoritas (salvar/remover destino) + localStorage
- js/car.js             -> seleção de carro + autonomia
- test/                 -> testes automatizados (node:test)
- public/               -> manifesto, service worker e ícone (PWA)
- assets/               -> imagens/ícones
- PROGRESSO.md          -> memória do projeto
- README.md             -> resumo

## Fase atual
Projeto concluído: Fases 1–26, Rodada 9 (Fases 27–42) e Rodada 10 (Fases 43–68).
Suíte com 211 testes e build de produção validado.

## Microetapas concluídas
- Microetapa 1: Preparando a estrutura inicial (projeto Vite + pastas + arquivos)
- Microetapa 2: Montar HTML inicial (topbar + painel lateral + div #map) e CSS base
- Microetapa 3: Inicializar o mapa Leaflet (js/map.js + camada OSM + import em main.js)
- Microetapa 4: Painel lateral com controles iniciais
  (botão "minha localização" com marker no mapa + seleção de carro +
  autonomia + bateria, salvo em localStorage via js/car.js)
- Microetapa 5: Postos de recarga via Overpass API (js/stations.js)
  - 4 endpoints com fallback POST/GET, timeout 30s, normalização dos dados
    (nome, operador, potência kW, conectores, horário, tarifa)
  - Marcadores no mapa com cor por potência (>=50 kW verde, <50 âmbar)
  - Lista no painel com contagem (badge), distância até o usuário,
    clique centraliza e abre o popup; legenda de cores
  - Extras de front-end: botão secundário, estados hover/foco,
    lista com scroll, seções com cabeçalho
- Microetapa 6: Rota com Leaflet Routing Machine (js/route.js)
  - Campo de destino + geocoding (Nominatim, aceita "lat, lng") + botões
    Traçar/Limpar, resumo no painel: distância, tempo total e ETA
  - Rota OSRM (demo) com linha azul, marcador verde no destino,
    painel de instruções em pt-BR (tema escuro, recolhível, top-right)
  - js/leaflet-global.js expõe window.L (o bundle do LRM lê window['L'])
  - Front-end: seção Rota, inputs com focus/placeholder, resumo destacado,
    overrides de tema escuro do LRM
  - Testado em navegador headless (Chrome): sem erros de console,
    geocoding e rota OSRM funcionando (ex.: 6,2 km / 12 min)
- Microetapa 7: Paradas de recarga ao longo da rota
  - js/route.js: planStops (1ª perna = alcance útil atual; demais =
    autonomia × (80%-10%)), pointAtKm sobre o traçado, chargingMinutes
    (kWh da bateria ÷ potência do posto), popup da parada
  - js/stations.js: findStationNear com raio de 8 km estendendo para
    20 km se vazio; potência lida de socket:*:output, `capacity` (padrão
    BR no OSM, ex. "120kw") ou do nome ("DC - 120kw"); DC/AC inferido
  - js/map.js: marcadores numerados roxos das paradas (divIcon)
  - Painel: seção "Paradas" (badge, lista com desvio e tempo de recarga,
    clique centraliza), resumo ganhou linha "Paradas de recarga" e a
    chegada prevista agora soma o tempo de recarga
  - Recalcula automaticamente ao trocar carro/bateria; limpa ao apagar rota
  - Carros ganharam `kWh` de bateria (+ campos "Bateria (kWh)" no modo
    personalizado)
  - Teste E2E headless (SP → RJ, 443 km): 1 parada no km 240,
    "Eletroposto Graal Itatiaia DC - 120kw", +16 min de recarga,
    chegada 06:41 (era 86 min quando a potência não era lida)
- Microetapa 8: Acompanhamento da viagem (js/trip.js)
  - Botão "Iniciar viagem" (só habilitado com rota) usa watchPosition;
    marcador azul acompanha sem puxar o mapa (recenter só quando pede)
  - buildRouteIndex (distâncias acumuladas) + nearestOnRoute projetam a
    posição no traçado: km percorridos, faltantes e desvio em metros
  - Barra de progresso + ETA ao vivo (tempo proporcional ao restante +
    recarga das paradas ainda à frente)
  - Desvio > 150 m por 3 leituras seguidas -> recalcula a rota do ponto
    atual até o mesmo destino e refaz paradas/ETA (js/main.js recalcTrip)
  - Encerrar viagem limpa o watch e a UI
  - Teste E2E headless (posições sintéticas na rota SP→RJ):
    progresso 0%/66%/90%, ETA 03:19 -> 23:19 -> 21:47, desvio recalculou
    (443 km -> 230 km do novo ponto) e encerrar zera a UI
  - Bug corrigido no teste: ETA usava totalKm inexistente (NaN/Invalid Date)
  - Hook de teste: window.EVRC (processPosition/getRoute/isTripActive)
- Microetapa 9: Alertas Waze-like (js/alerts.js)
  - Tipos: Pardal, Polícia, Radar, Alagamento, Buraco com cores distintas
  - Reportar pela posição atual ("Ative sua localização para reportar")
  - Marcadores no mapa, popup com "Há X min · some em Y min" + botão
    Remover (ttl 60–360 min)
  - Verificador a cada 60s: avisa "Alerta a ~X km à frente" quando perto
    (raio 1,2 km)
  - Persistência em localStorage, atualização/limpeza
  - Front-end: grid de botões coloridos, painel "Alertas" no sidebar
  - Reporte usa posição atual do marcador "Você está aqui"
- Microetapa 10: Polimento final
  - Meta tags adicionados (description)
  - Acessibilidade: aria-labels em botões principais
  - Melhorias em mensagens de erro (geolocalização, GPS, rota, postos, Overpass)
  - Scroll estilizado na lista de postos/paradas
  - Botões desabilitados com cursor not-allowed
  - Correções de encoding/UX
- Microetapa 11: Filtros de postos + custo de recarga (Fase 5)
  - js/stations.js: CONNECTOR_FILTERS, stationMatchesConnector, filterStations
    (potência mínima e conector, com equivalências CCS/CCS2, Tesla etc.)
  - Painel Postos: selects "Potência mínima" (50/100/150 kW) e "Conector";
    marcadores e lista recalculados no cliente, badge/status mostram filtrados
  - Tarifa (R$/kWh) editável na seção Carro; salva em prefs (migra prefs antigas)
  - js/route.js: chargingEnergyKwh, stopCostBRL, formatBRL; popup/lista de
    paradas e resumo ganharam "Custo de recarga"; recalcula ao mudar a tarifa
    sem refazer requisições Overpass
  - Postos marcados como "Grátis" no OSM entram com custo zero
- Microetapa 12: Rotas favoritas (Fase 5)
  - js/favorites.js: getFavorites/addFavorite/removeFavorite/shortLabel com
    persistência em localStorage (`evrc.favorites`), dedupe por coordenada
  - Painel "Favoritos": botão "Salvar destino atual" (habilita após traçar),
    lista com nome + endereço, clique retraça a rota e "×" remove
  - Nome curto derivado do endereço (antes da primeira vírgula)
  - Refatoração em main.js: traceTo (geocode) + traceToDestination (rota),
    reaproveitados pelo botão Traçar e pelos favoritos
- Microetapa 13: Alertas com voz (Fase 5)
  - Preferência "Avisar por voz" (checkbox na seção Alertas), salva em prefs
  - js/alerts.js: isSpeechSupported + speakAlert (SpeechSynthesis pt-BR,
    distância em metros/km, cancela a fala anterior)
  - checkNearbyAlerts fala "Atenção: <tipo> a <distância>" ao chegar perto,
    com throttle de 5 min por alerta; texto/estado da UI mantidos
  - Sem suporte no navegador: checkbox desmarcado com aviso
  - Bug corrigido: startAlertWatcher era chamado duas vezes, duplicando
    listeners dos botões e podendo reportar alertas em dobro
- Microetapa 14: Custo e consumo ao vivo na viagem (Fase 5)
  - renderTripProgress agora calcula energia consumida (km × kWh/autonomia),
    custo da energia, custo das recargas ainda à frente e custo estimado total
  - Novas linhas no trip-box: "Consumo", "Recarga à frente", "Custo estimado"
  - Eficiência usa carro atual (kWh ÷ autonomia) e tarifa de prefs
  - Trocar a tarifa com viagem ativa re-renderiza os custos na hora
    (lastTripProgress + refreshCostUi); encerrar viagem limpa os campos
- Microetapa 15: PWA / offline básico (Fase 5)
  - public/manifest.webmanifest (standalone, tema escuro, ícone maskable)
  - public/icons/icon.svg (raio + anel azul) e favicon no index.html
  - public/sw.js: precache do app shell, navegação network-first com fallback
    ao index em cache, estáticos same-origin cache-first/atualização
  - Registro do service worker só em produção (import.meta.env.PROD);
    manifest e theme-color no index.html
  - Instalável; funciona offline após a 1ª visita (app shell)
- Microetapa 16: Code splitting + limpeza de imports (Fase 6)
  - Novo js/utils.js (distanceKm, escapeHtml, coordLat/coordLng, CHARGE,
    formatDistance/Duration/Eta/BRL, chargingEnergyKwh/Minutes, stopCostBRL)
  - main/route/trip/stations passaram a importar do utils; route.js (Leaflet
    Routing Machine) agora é carregado só on-demand via getRouteMod
  - Removidos getStationsMod/getTripMod (dynamic imports ineficazes); usos
    trocados por imports estáticos -> some o aviso INEFFECTIVE_DYNAMIC_IMPORT
  - Bundle inicial: ~733 kB -> ~181 kB (gzip ~122 -> ~54 kB); chunk lazy de
    rota ~551 kB (gzip ~69 kB) + CSS próprio
  - Bug corrigido: resetTripUi chamava stopTrip() sem import, então encerrar
    a viagem não parava o watchPosition; agora encerra de verdade
- Microetapa 17: Testes automatizados (Fase 6)
  - test/logic.test.js com node:test (12 testes): utils (distância, formato,
    energia/recarga, custo), filtros de postos, favoritos e alertas
  - localStorage mockado em Node; script `npm test` (node --test)
  - Sem novas dependências
- Microetapa 18: Projeção na rota + busca otimizada (Fase 6)
  - Novo js/geo.js (puro): buildRouteIndex + nearestOnRoute com projeção
    perpendicular no segmento (distância e quilômetro percorrido mais precisos)
  - Busca com janela de 60 pontos a partir da última posição (~49x menos
    cálculos) e fallback para varredura completa se o ponto estiver a >3 km
  - trip.js importa/re-exporta do geo e guarda lastIdx (reset ao (re)iniciar)
  - test/geo.test.js (6 testes): acumulado, projeção nos dois segmentos,
    janela, fallback e casos vazios -> total de 18 testes passando
- Microetapa 19: Filtros de postos nas paradas (Fase 6)
  - findStationNear/searchNear recebem os filtros (potência + conector) e
    filtram os candidatos antes de pontuar; fallback de raio 8 -> 20 km mantém
    os filtros
  - Mudar um filtro com rota ativa dispara rebuildPlan (debounce 250 ms)
  - Popup/lista/status avisam quando não há posto compatível com os filtros
  - test/stations.test.js (3 testes, fetch mockado): escolha por proximidade,
    filtro de conector e potência sem resultado -> total de 21 testes
- Microetapa 20: Desvio real nas paradas (Fase 6)
  - js/route.js: traceRoute aceita waypoints `via` (origem -> postos -> destino);
    corrigido encoding ("Parada · km", "Potência")
  - main.js separa rota base (origem -> destino) da rota ativa: planStops usa
    sempre a base; após escolher os postos, refaz a rota passando por eles
  - js/geo.js: viaPointsFromStops (waypoints dos postos na ordem) e reprojectStops
    (projeta o posto na rota via -> atKm/desvio/onRoute reais; marcador no posto)
  - Distância, tempo, ETA e custo agora incluem o desvio real; lista/popup mostram
    "na rota" quando o traçado passa pelo posto
  - Cache por assinatura dos postos (viaKey) evita re-rotas desnecessárias ao
    trocar carro/bateria/tarifa; timeout de 20 s cai para a rota direta
  - test/geo.test.js (+3): viaPointsFromStops e reprojectStops (na rota e fora)
    -> total de 29 testes
- Microetapa 21: Cache de postos por área (Fase 6)
  - js/stations.js: cache em memória por bbox (chave arredondada, TTL 5 min),
    fetchChargingStations(bbox, { force }) e clearStationsCache
  - Evita refazer Overpass ao alternar filtros ou replanejar as paradas
  - test/stations.test.js (+1): reaproveita cache e force -> total de 30 testes
- Microetapa 22: Aviso de autonomia por trecho (Fase 6)
  - js/geo.js: legDistances(totalKm, stopsKm) divide a rota em trechos
  - Resumo ganhou "Maior trecho" (âmbar quando passa do alcance útil)
  - Status das paradas avisa "maior trecho X km > alcance Y km"
  - test/geo.test.js (+1) -> total de 31 testes
- Microetapa 23: Bateria estimada por trecho (Fase 6)
  - js/utils.js: estimateBatteryPct (consumo por perna, reinicia na carga)
  - trip-box ganhou "Bateria estimada" (âmbar quando abaixo da chegada)
  - test/logic.test.js (+1) -> total de 32 testes
- Microetapa 24: Retomar última rota (Fase 6)
  - js/session.js: saveLastDestination/getLastDestination/clearLastDestination
    em localStorage (`evrc.lastRoute`)
  - Ao traçar salva o destino; ao limpar remove; ao abrir preenche o destino e
    sugere retomar (sem requisição automática)
  - test/logic.test.js (+1) -> total de 33 testes
- Microetapa 25: Simulação de viagem (Fase 6)
  - js/trip.js: startSimulation percorre a rota com pointAtKm (setInterval),
    isSimulating; stopTrip limpa o timer; isTripActive cobre GPS e simulação
  - Botão "Simular viagem" no painel Rota (habilitado com rota) para testar
    progresso/ETA/bateria sem GPS real
  - Sem testes (depende de Leaflet/DOM)
- Microetapa 26: Acessibilidade das listas e status (Fase 6)
  - status com role=status/aria-live=polite (localização, postos, rota, viagem,
    favoritos, paradas, alertas)
  - itens de postos/paradas/favoritos viram botões acessíveis (tabindex,
    role=button, Enter/Espaço) via makeActivatable
  - foco visível nos itens (.station-item:focus-visible)
- Microetapa 27: Busca e ordenação de postos (Fase 6)
  - js/stations.js: normalizeText + searchStations (nome/operador, ignora
    acento e caixa)
  - Painel de postos ganhou campo de busca e seletor de ordenação
    (distância, potência, nome); renderStationList/renderFilteredStations
    aplicam busca + filtros + ordenação
  - test/logic.test.js (+1) -> total de 34 testes
- Microetapa 28: Exportar/importar dados (Fase 6)
  - js/data.js: exportData (prefs, favoritos, alertas + metadados) e
    importData com validação do formato
  - Botões Exportar (download JSON) e Importar (input file) na seção Dados;
    após importar recarrega prefs, carro, favoritos, alertas e replaneja
  - test/logic.test.js (+2) -> total de 36 testes
- Microetapa 29: Consumo estimado no resumo da rota (Fase 6)
  - Linha "Consumo estimado" (kWh e custo) usando eficiência média
    (kWh ÷ autonomia) do carro selecionado
- Microetapa 30: Testes adicionais de carro e alertas (Fase 6)
  - test/car.test.js: getPrefs mesclando padrões, getCar personalizado e
    getUsefulRange (+ mock de localStorage)
  - test/logic.test.js: alertas expirados são descartados e tipo inválido
    é ignorado
  - total de 39 testes
- Microetapa 31: Alerta de bateria baixa na viagem (Fase 6)
  - renderTripProgress avisa (status + voz, se ativada) quando a bateria
    estimada fica abaixo do mínimo de chegada; avisa só uma vez por viagem
  - js/alerts.js: speakText extraído de speakAlert para reuso
  - test/logic.test.js (+1) -> total de 40 testes
- Microetapa 32: Histórico de rotas recentes (Fase 6)
  - js/session.js: getRecentDestinations/addRecentDestination/
    clearRecentDestinations (máx. 5, sem duplicatas, chave evrc.recent)
  - Chips de rotas recentes no painel Rota; clique retraça o destino
  - evrc.recent incluído no backup de dados
  - test/logic.test.js (+1) -> total de 41 testes
- Microetapa 33: Compartilhar rota por URL (Fase 6)
  - js/share.js: buildShareUrl (lat/lng/label) e parseShareParams com validação
  - Botão "Compartilhar rota" copia o link (clipboard + fallback execCommand)
  - Ao abrir um link compartilhado, o destino é preenchido no painel
  - test/logic.test.js (+2) -> total de 43 testes
- Microetapa 34: README ampliado (Fase 6)
  - Recursos, stack, scripts, estrutura, dados no localStorage, privacidade
    e limitações; comandos com npm.cmd no Windows
- Microetapa 35: Testes de pointAtKm (Fase 6)
  - test/geo.test.js (+2): interpolação início/meio/fim e casos vazios
  - total de 45 testes
- Microetapa 36: Filtro de postos perto da rota (Fase 6)
  - js/geo.js: stationsNearRoute (desvio máximo em km)
  - Checkbox "Somente perto da rota (até 2 km)"; aplica sobre os filtros/busca
    e usa a rota base (índice em cache)
  - test/geo.test.js (+1) -> total de 46 testes
- Microetapa 37: ETA com data em viagens que cruzam o dia (Fase 6)
  - utils.formatEta aceita "now" e prefixa dd/mm quando a chegada é em outro dia
  - test/logic.test.js (+1) -> total de 47 testes
- Microetapa 38: Limpar rotas recentes (Fase 6)
  - Chip "Limpar" ao lado das rotas recentes (clearRecentDestinations)
- Microetapa 39: Postos ordenados pela posição na rota (Fase 6)
  - Com o filtro "perto da rota" e ordenação por distância, a lista ordena
    pelo km ao longo da rota e mostra "km X da rota" em cada posto
- Microetapa 40: Filtros de postos persistentes (Fase 6)
  - Preferências stationMinPower/stationConnector/stationSort em car.js
  - applyStationFilterControls restaura os controles; mudanças salvam prefs
  - test/car.test.js: padrão de stationSort
- Microetapa 41: Estado do mapa persistido (Fase 6)
  - map.js salva centro/zoom em evrc.mapView (moveend/zoomend) e restaura
    no initMap
- Microetapa 42: Botão "Centralizar rota" (Fase 6)
  - map.js fitBoundsToCoords; botão habilita com rota e enquadra as coords
- Microetapa 43: Bateria prevista na chegada (Fase 6)
  - Linha "Bateria na chegada" no resumo (estimateBatteryPct no fim da rota),
    com destaque quando abaixo do mínimo de chegada
- Microetapa 44: Histórico de viagens concluídas (Fase 6)
  - js/history.js: getTrips/addTrip/clearTrips (máx. 10, chave evrc.trips)
  - Ao atingir ~100% da viagem (GPS ou simulação), registra destino,
    distância, tempo, energia e custo; seção "Viagens concluídas" com limpar
  - evrc.trips incluído no backup
  - test/logic.test.js (+2) -> total de 49 testes
- Microetapa 45: Botão "Atualizar postos" (Fase 6)
  - searchStations(force) usa fetchChargingStations com force para ignorar
    o cache de 5 min
- Microetapa 46: Tarifa na lista de postos (Fase 6)
  - Lista mostra "Grátis"/"Cobrança" quando o OSM informa fee
- Microetapa 47: Enter traça a rota (Fase 6)
  - keydown no campo de destino dispara "Traçar rota"
- Microetapa 48: Metadados PWA (Fase 6)
  - manifest: id, dir, display_override, categories
  - index: metas apple-mobile-web-app e apple-touch-icon
- Microetapa 49: Cache do service worker atualizado (Fase 6)
  - CACHE evrc-v1 -> evrc-v2 (limpa caches antigos na ativação)
- Microetapa 50: Horário da última busca de postos (Fase 6)
  - Status mostra "atualizado HH:MM" após carregar/atualizar postos
- Microetapa 51: Filtro "perto da rota" persistido (Fase 6)
  - Preferência stationOnRoute restaura o checkbox; retraçar/limpar rota
    reaplica a lista
- Microetapa 52: Energia no histórico (Fase 6)
  - Cada viagem mostra também kWh no meta
- Microetapa 53: README atualizado (Fase 6)
  - Novos recursos, chaves evrc.trips/evrc.mapView e privacidade
- Microetapa 54: Verificação final da rodada (Fase 6)
  - IDs novos conferidos, 49 testes passando e build de produção OK
- Microetapa 55: Deduplicação de alertas (Fase 6)
  - alerts.js ignora reporte do mesmo tipo a até 50 m de um alerta ativo
  - test/logic.test.js: mesmo tipo perto não duplica, tipo distante duplica
- Microetapa 56: Lista de alertas ativos (Fase 6)
  - Painel mostra tipo, idade, tempo restante e botão de remover
  - Reaproveita o handler global de .alert-remove-btn
- Microetapa 57: Escala no mapa (Fase 6)
  - L.control.scale (métrico, canto inferior esquerdo)
- Microetapa 58: Círculo de alcance útil (Fase 6)
  - map.js showRangeCircle/clearRangeCircle; preferência showRange
  - Toggle no painel do carro; atualiza ao localizar/ajustar bateria
- Microetapa 59: Ação "Traçar até aqui" nos postos (Fase 6)
  - Botão no popup do posto (data-station-id) abre rota até ele
  - Listener de popupopen em main.js
- Microetapa 60: Filtro "somente recarga gratuita" (Fase 6)
  - filterStations aceita freeOnly; preferência stationFreeOnly persistida
  - Aplicado também ao plano de paradas
- Microetapa 61: Km da rota na lista sempre que houver rota (Fase 6)
  - renderStationList recebe routeIndex e sortByRoute separados; a meta
    "km X da rota" aparece mesmo sem o filtro de proximidade
- Microetapa 62: Custo total no resumo (Fase 6)
  - Linha "Custo total" = energia da viagem + recarga
- Microetapa 63: Bateria restante em kWh na viagem (Fase 6)
  - Trip box mostra percentual e kWh restantes estimados
- Microetapa 64: Retraçar rota pelo histórico (Fase 6)
  - addTrip guarda lat/lng; itens do histórico são acionáveis
  - test/logic.test.js: coordenadas salvas e ausentes viram null
- Microetapa 65: Web Share no compartilhamento (Fase 6)
  - Usa navigator.share quando disponível; cancelamento não copia link
- Microetapa 66: Confirmação ao importar backup (Fase 6)
  - window.confirm antes de substituir dados; cancelar limpa o input
- Microetapa 67: Botão "Instalar app" (Fase 6)
  - Captura beforeinstallprompt, esconde após appinstalled
- Microetapa 68: Módulo de coordenadas (Fase 6)
  - js/coords.js com parseCoords (usado por route.js) e testes próprios
- Microetapa 69: Testes de potência dos postos (Fase 6)
  - powerFromText/parsePower exportados; cobre socket/capacity/nome
- Microetapa 70: Testes de formatos (Fase 6)
  - Limites de formatDistance/formatDuration e inválidos em formatBRL
- Microetapa 71: Testes de bateria (Fase 6)
  - estimateBatteryPct com autonomia 0, percurso negativo e paradas fora
- Microetapa 72: Busca por múltiplos termos (Fase 6)
  - searchStations exige todos os termos (ex.: "graal rodovia")
- Microetapa 73: README atualizado (Fase 6)
  - Novos recursos, coords/history e descrição dos dados
- Microetapa 74: Verificação final da rodada (Fase 6)
  - 59 testes passando, build de produção OK e IDs novos conferidos
- Microetapa 75: Ponto do mapa como destino (Fase 6)
  - Clique no mapa abre marcador temporário com "Definir como destino"
  - map.js showTempPoint/clearTempPoint; clique em camadas não dispara
- Microetapa 76: Marcadores de origem e destino (Fase 6)
  - route.js cria/limpa originMarker junto com destMarker
- Microetapa 77: Filtro "aberto 24h" (Fase 6)
  - filterStations aceita open24h; preferência station24h persistida
  - test/logic.test.js: filtra somente status 24h
- Microetapa 78: Resumo no compartilhamento (Fase 6)
  - share.js buildShareText (destino + distância + chegada)
  - Web Share e cópia usam o texto; teste de ida e volta
- Microetapa 79: Backup com estado do mapa e validação do app (Fase 6)
  - DATA_KEYS inclui evrc.mapView; importData exige app correto
  - Testes de export/import e de app estrangeiro
- Microetapa 80: Apagar todos os dados (Fase 6)
  - data.js clearAllData (inclui lastRoute); botão com confirmação
  - Teste garante remoção das chaves
- Microetapa 81: Indicador online/offline (Fase 6)
  - Status na topbar; botões de postos desabilitam offline
- Microetapa 82: Totais no histórico (Fase 6)
  - Soma de km, kWh e custo exibida no status do histórico
- Microetapa 83: Confirmação ao limpar histórico (Fase 6)
  - window.confirm antes de clearTrips
- Microetapa 84: Próxima parada na viagem (Fase 6)
  - Trip box mostra km da próxima parada e distância restante
- Microetapa 85: Atalhos de bateria (Fase 6)
  - Botões 20/50/80/100% atualizam o slider e persistem
- Microetapa 86: Raio de aviso configurável (Fase 6)
  - Preferência alertRadiusKm (1–10) usada no checkNearbyAlerts
  - Teste do limite de raio no nearestAlert
- Microetapa 87: Reportar alerta sem GPS (Fase 6)
  - Usa o centro do mapa quando não há posição
- Microetapa 88: Filtro de tipo de alerta (Fase 6)
  - Select filtra a lista e o status mostra quantos de cada tipo
- Microetapa 89: Limpar cache de postos (Fase 6)
  - Botão chama clearStationsCache e zera o horário de atualização
- Microetapa 90: Metadados Open Graph (Fase 6)
  - og:title/description/type e twitter:card no index
- Microetapa 91: Atalhos do PWA (Fase 6)
  - manifest.shortcuts para rota/favoritos; main trata ?action=
- Microetapa 92: Tempo total no resumo (Fase 6)
  - Linha soma direção + recarga e é resetada com a rota
- Microetapa 93: Contagem de postos grátis (Fase 6)
  - Status da lista mostra quantos postos visíveis são gratuitos
- Microetapa 94: Verificação final da rodada (Fase 6)
  - 64 testes passando, build de produção OK e IDs novos conferidos
- Microetapa 95: Ordenação de postos extraída para sortStations (Fase 6)
  - Modos distância/potência/nome/grátis e modo rota; testes
- Microetapa 96: tripTotals/energyForDistance/effectiveChargePower (Fase 6)
  - Energia, recarga, custos e potência efetiva centralizados; testes
- Microetapa 97: Teste de filtros combinados de postos (Fase 6)
  - Potência + conector + grátis + 24h no mesmo cenário
- Microetapa 98: Teste de potência de recarga desconhecida (Fase 6)
  - chargingMinutes cai para 22 kW quando o posto não informa potência
- Microetapa 99: Testes de preferências de carga inválidas (Fase 6)
  - getChargePrefs trata ausência, NaN e limites
- Microetapa 100: Teste de alcance com carro personalizado (Fase 6)
  - getUsefulRange respeita autonomia/bateria do carro custom
- Microetapa 101: Teste de ETA virando o dia (Fase 6)
  - Chegada após a meia-noite mostra a data
- Microetapa 102: Teste de link preservando parâmetros (Fase 6)
  - buildShareUrl mantém query existente ao adicionar destino
- Microetapa 103: Teste de decodificação do rótulo (Fase 6)
  - parseShareParams decodifica e apara espaços
- Microetapa 104: Teste de distância zero/simétrica (Fase 6)
  - Mesmo ponto retorna 0 e a ordem dos pontos não altera o valor
- Microetapa 105: Link do OpenStreetMap no popup do posto (Fase 6)
  - Abre o ponto no OSM em nova aba
- Microetapa 106: Ordenação "grátis primeiro" (Fase 6)
  - Nova opção no seletor de ordenação
- Microetapa 107: Energia total no resumo (Fase 6)
  - Soma energia de deslocamento + recarga
- Microetapa 108: Recarga total no resumo (Fase 6)
  - Mostra os kWh que serão carregados nas paradas
- Microetapa 109: Recarga restante na viagem (Fase 6)
  - Tempo total de recarga ainda pendente
- Microetapa 110: Chegada à próxima parada (Fase 6)
  - ETA parcial até a próxima parada
- Microetapa 111: Potência máxima de recarga (Fase 6)
  - Preferência/entrada limita a potência usada no plano
- Microetapa 112: effectiveChargePower + testes (Fase 6)
  - Combina potência do posto e limite do carro
- Microetapa 113: Copiar coordenadas do posto (Fase 6)
  - Botão no popup copia lat/lng formatados
- Microetapa 114: Desvio do posto na lista (Fase 6)
  - Lista mostra km na rota e desvio quando fora dela
- Microetapa 115: Resumo dos filtros ativos (Fase 6)
  - Status de postos descreve filtros e busca aplicados
- Microetapa 116: Desvio total no resumo (Fase 6)
  - Soma o desvio dos postos que não estão na rota
- Microetapa 117: Velocidade da simulação (Fase 6)
  - Seletor 1x/2x/4x altera o intervalo da simulação
- Microetapa 118: Pausar/retomar simulação (Fase 6)
  - trip.js mantém estado e o botão alterna pausa/retomada
- Microetapa 119: Seguir posição no mapa (Fase 6)
  - Opção centraliza o mapa no progresso da viagem
- Microetapa 120: Atalhos de teclado (Fase 6)
  - / foca a busca, D o destino e Esc limpa a rota
- Microetapa 121: Dica de atalhos na interface (Fase 6)
  - Texto de ajuda na seção Rota
- Microetapa 122: Bipe de aproximação (Fase 6)
  - WebAudio toca um bipe curto com deduplicação por alerta
- Microetapa 123: Botão testar voz (Fase 6)
  - Fala uma frase de teste e desabilita sem suporte
- Microetapa 124: Distância até alertas na lista (Fase 6)
  - Cada alerta mostra a distância da posição atual
- Microetapa 125: Favoritos mais recentes primeiro (Fase 6)
  - Lista ordenada por createdAt
- Microetapa 126: Horário nas viagens do histórico (Fase 6)
  - Data e hora de conclusão na lista
- Microetapa 127: Uso de armazenamento (Fase 6)
  - storageUsageBytes + formatBytes exibidos na seção Dados
- Microetapa 128: Nome do backup com data/hora (Fase 6)
  - Evita sobrescrever arquivos exportados
- Microetapa 129: Limite de 2 MB na importação (Fase 6)
  - Rejeita arquivos grandes antes de ler
- Microetapa 130: Service worker v3 (Fase 6)
  - Stale-while-revalidate para assets estáticos
- Microetapa 131: prefers-reduced-motion (Fase 6)
  - Reduz animações/transições para quem prefere
- Microetapa 132: Layout para telas <=480px (Fase 6)
  - Ajustes de espaçamento, botões e mapa
- Microetapa 133: Foco visível em controles (Fase 6)
  - outline consistente em botões, selects e inputs
- Microetapa 134: Aviso noscript (Fase 6)
  - Mensagem quando o JavaScript está desativado
- Microetapa 135: Copiar resumo da rota (Fase 6)
  - Copia distância, tempos, paradas, consumo, custo e chegada
- Microetapa 136: Limpar busca/filtros de postos (Fase 6)
  - Botão restaura busca, potência, conector, grátis, 24h e rota
- Microetapa 137: Testes de ordenação na rota (Fase 6)
  - sortStations usa traveledKm quando routeMode está ativo
- Microetapa 138: Testes de tripTotals (Fase 6)
  - Soma energia, recarga, custos e minutos
- Microetapa 139: Testes de energia inválida (Fase 6)
  - energyForDistance zera autonomia/km/capacidade inválidas
- Microetapa 140: Testes de potência efetiva (Fase 6)
  - effectiveChargePower cobre posto, limite e ausências
- Microetapa 141: Teste de uso de armazenamento (Fase 6)
  - Mede apenas as chaves do app
- Microetapa 142: Teste do popup com OSM/escape (Fase 6)
  - Link do OSM e nome escapado no HTML
- Microetapa 143: Teste de link com query existente (Fase 6)
  - buildShareUrl preserva foo/action
- Microetapa 144: Verificação final da rodada (Fase 6)
  - 79 testes passando, build OK e 102 IDs conferidos

## Limitações conhecidas
  - npm.ps1 bloqueado pela execution policy do PowerShell -> usar `npm.cmd` nos comandos.
  - Geolocalização só funciona em contexto seguro (localhost ou HTTPS).
  - Overpass abortou no Chrome headless deste ambiente; a busca agora termina
    em até 20 s (8 s por tentativa) e mostra falha, em vez de ficar presa em
    "Buscando postos...".
  - Paradas são planejadas sobre a rota base (origem -> destino) e o desvio real
    é aplicado depois; em desvios muito grandes o espaçamento pode ficar levemente
    otimista.
  - GPS real não testado (headless nega permissão) -> testar "Iniciar
    viagem" no celular/desktop com localização liberada.
  - Chunk lazy da rota (Leaflet Routing Machine) tem ~551 kB; é carregado só
    ao traçar rota. Avaliar alternativas de bundle no futuro, se necessário.
  - Voz depende do SpeechSynthesis do navegador (qualidade varia); testar em
    desktop e celular reais.
  - Consumo ao vivo usa eficiência média (kWh ÷ autonomia), não telemetria
    real do veículo.
  - Offline cobre o app shell; mapa, postos, rotas e geocoding ainda dependem
    de rede (OSM/Overpass/OSRM/Nominatim).
  - O plano atual do GitHub não permite Pages neste repositório privado; o
    deploy fica ignorado até o Pages ser habilitado e `EVRC_PAGES_ENABLED=true`
    ser definido.

## Status
Fases 1–5 concluídas (Microetapas 11–15). Fase 6: Microetapas 16 (code
splitting), 17 (testes), 18 (projeção na rota), 19 (filtros nas paradas),
20 (desvio real), 21 (cache de postos), 22 (autonomia por trecho), 23 (bateria
por trecho), 24 (retomar última rota), 25 (simulação de viagem), 26
(acessibilidade), 27 (busca/ordenação de postos), 28 (exportar/importar dados),
29 (consumo estimado), 30 (testes adicionais), 31 (alerta de bateria baixa),
32 (rotas recentes), 33 (compartilhar rota), 34 (README), 35 (testes de
pointAtKm), 36 (postos perto da rota), 37 (ETA com data), 38 (limpar recentes),
39 (ordenação pela posição na rota), 40 (filtros persistentes), 41 (estado do
mapa), 42 (centralizar rota), 43 (bateria na chegada), 44 (histórico de
viagens), 45 (atualizar postos), 46 (tarifa na lista), 47 (Enter para traçar),
48 (metadados PWA), 49 (cache do SW v2), 50 (horário dos postos), 51 (filtro
na rota persistido), 52 (energia no histórico), 53 (README) e 54 (verificação
final), 55 (deduplicação de alertas), 56 (lista de alertas), 57 (escala),
58 (círculo de alcance), 59 (traçar até posto), 60 (filtro grátis), 61 (km da
rota na lista), 62 (custo total), 63 (bateria em kWh), 64 (retraçar pelo
histórico), 65 (Web Share), 66 (confirmação na importação), 67 (instalar app),
68 (módulo de coordenadas), 69 (testes de potência), 70 (testes de formatos),
71 (testes de bateria), 72 (busca multi-termo), 73 (README) e 74 (verificação
final), 75 (ponto do mapa como destino), 76 (marcadores origem/destino),
77 (filtro 24h), 78 (resumo no compartilhamento), 79 (backup/validação),
80 (apagar dados), 81 (online/offline), 82 (totais no histórico), 83 (confirmar
limpeza), 84 (próxima parada), 85 (atalhos de bateria), 86 (raio de aviso),
87 (alerta sem GPS), 88 (filtro de alerta), 89 (limpar cache), 90 (Open Graph),
91 (atalhos PWA), 92 (tempo total), 93 (postos grátis) e 94 (verificação
final), 95 (sortStations), 96 (totais de viagem), 97–104 (testes de filtros,
carga, alcance, ETA, link, coordenadas e distância), 105 (link OSM), 106
(grátis primeiro), 107–108 (energia/recarga no resumo), 109–110 (recarga e
chegada da próxima parada), 111–112 (potência máxima de recarga), 113 (copiar
coordenadas), 114 (desvio na lista), 115 (resumo de filtros), 116 (desvio
total), 117–118 (velocidade e pausa da simulação), 119 (seguir no mapa), 120–121
(atalhos e dica), 122 (bipe), 123 (testar voz), 124 (distância de alertas),
125 (favoritos recentes), 126 (horário no histórico), 127 (uso de
armazenamento), 128 (nome do backup), 129 (limite de importação), 130 (SW v3),
131–133 (movimento reduzido, mobile e foco), 134 (noscript), 135 (copiar
resumo), 136 (limpar busca/filtros), 137–143 (testes de ordenação, totais,
energia, potência, armazenamento, popup e link) e 144 (verificação final)
prontas. Suíte com 79 testes.

## Rodada 7 (Microetapas 145–344)

### Fase 7 (145–164) — utilidades e geo
- `clamp`, `toFiniteNumber` e `isValidLatLng` centralizados em `utils.js`.
- Formatos de distância/duração/ETA retornam `—` para valores inválidos.
- `estimateBatteryPct` valida trecho, base e limites das paradas.
- `buildRouteIndex`, `nearestOnRoute`, `pointAtKm` e `stationsNearRoute`
  aceitam rotas vazias/curtas e entradas inválidas sem quebrar.
- `planStops` ganhou `maxStops` (1–50, padrão 12) e validação numérica.
- Testes de borda em `logic.test.js` e `geo.test.js`.

### Fase 8 (165–184) — preferências e dados
- `sanitizePrefs` valida carro, bateria, autonomia, kWh, preço, potência,
  percentuais, filtros, raio, velocidade e booleanos.
- `getPrefs`/`savePrefs` usam preferências saneadas; `getChargePrefs` e
  `getCar` aplicam limites.
- Backup schema v2 com `DATA_VERSION`, importação `merge`/`replace` e rejeição
  de versão futura.
- `summarizeBackup` resume contagens por chave.
- Testes em `car.test.js` e `logic.test.js`.

### Fase 9 (185–204) — postos
- `normalizeStation` valida coordenadas e normaliza conector, tarifa e 24h.
- Deduplicação por id ou nome próximo; cache LRU de 24 áreas.
- `stationScore` prioriza potência com penalidade de desvio; busca usa score.
- Filtro por potência máxima e busca por tarifa/horário/conectores.
- `stationSummary` conta rápidos, grátis, 24h e sem potência.
- Popup com link do Google Maps e coordenadas.
- Testes em `stations.test.js`.

### Fase 10 (205–224) — plano de rota
- Novo `plan.js`: `pendingStops`, `nextStop`, `stopEtaSeconds`, `planStats`,
  `planWarnings` e `planStatusText`.
- Resumo da rota e status das paradas passaram a usar estatísticas únicas.
- Avisos de maior trecho, bateria na chegada, paradas sem posto e desvio.
- Histórico concluído usa `planStats` para energia/custo/tempo.
- Testes em `plan.test.js` e integração no `main.js`.

### Fase 11 (225–244) — viagem
- Novo `tripMath.js`: passo/duração da simulação, avanço limitado, velocidade
  média, percentual, tempo decorrido e tempo ativo sem pausas.
- Detecção de GPS parado por mais de 20 s com aviso.
- Simulação usa os helpers; posições inválidas são ignoradas.
- UI mostra velocidade média e tempo decorrido; pausa desconta do tempo ativo.
- Testes em `tripMath.test.js`.

### Fase 12 (245–264) — alertas
- Novos tipos: acidente, fiscalização e obras (8 no total), com prioridade.
- `dedupeAlerts`, `filterAlerts`, `sortAlerts`, `alertStats` e validação de
  coordenadas/tipo.
- Lista ordenada por prioridade, status com alertas expirando em 30 min e
  popup com código do tipo.
- Botões e filtro da UI para os novos tipos; CSS de cores.
- Testes em `alerts.test.js`.

### Fase 13 (265–284) — dados e PWA
- `describeBackup` resume o conteúdo para exportação/importação.
- Importação substitui os dados e mostra o resumo antes de confirmar.
- Service worker v4 sem `skipWaiting` automático, mensagem `SKIP_WAITING`,
  banner "Nova versão disponível" e recarga controlada.
- Manifest limpo com atalhos de rota, favoritos, alertas e histórico.
- Ações `?action=alerts` e `?action=history` rolam até a seção.
- Testes de resumo de backup.

### Fase 14 (285–304) — UI/UX
- Tema claro/escuro persistido em `evrc.theme`, com botão no topo.
- Toasts de sucesso/erro para exportar, importar, cache, filtros e rota.
- Ajuda de atalhos com `<details>` e tecla `?`.
- Estado de carregamento com `aria-busy` e spinner em botões.
- CSS para toast, tema claro, banner de atualização, atalhos e foco.

### Fase 15 (305–324) — integração
- `main.js` integra `plan.js`, `tripMath.js`, `stationSummary`, `describeBackup`
  e os novos helpers de alertas.
- Status de postos mostra rápidos/grátis/24h; status do plano mostra avisos.
- Build e suíte validados após a integração.

### Fase 16 (325–344) — documentação e verificação
- README atualizado com novos recursos, módulos e limitações.
- PROGRESSO atualizado até a MT344.
- Verificação final: 121 testes passando, build OK, 114 IDs únicos no HTML,
  111 referências `getElementById` existentes, manifest JSON válido e sem BOM
  nos arquivos editados.

## Rodada 8 (Microetapas 345–444)

### Fase 17 (345–354) — armazenamento seguro
- Novo `js/storage.js` com `storageAvailable`, `readJson`, `writeJson`,
  `removeKey`, `readText` e `writeText`.
- `favorites.js`, `history.js`, `session.js` e `alerts.js` deixaram de acessar
  `localStorage` diretamente e toleram quota/bloqueio do navegador.
- `isValidAlert`, `sanitizeAlert`, `ALERT_COLORS` e `ALERT_PRIORITY` exportados.
- Novo `test/storage.test.js` cobre JSON inválido, escrita bloqueada e remoção.

### Fase 18 (355–364) — favoritos e histórico
- `sanitizeFavorite`/`sanitizeTrip` validam rótulo, coordenadas e data.
- Favoritos com limite de 50, deduplicação e retorno
  `{ favorite, duplicate, error }`; histórico com limite de 10 e rótulo padrão.
- UI mostra erro de armazenamento ao salvar favorito.
- Novos `test/favorites.test.js` e `test/history.test.js`.

### Fase 19 (365–374) — backup e dados
- `sanitizeBackupData` valida o schema antes de importar; `DATA_LABELS` descreve
  o conteúdo e `evrc.theme` entrou em `DATA_KEYS`.
- `sanitizeList` retorna `null` quando uma lista não vazia só tem itens
  inválidos, evitando que `merge:false` apague dados existentes.
- Importação aplica o tema salvo; reset de dados menciona o tema.
- Novo `test/data.test.js` cobre backup inválido, tema e substituição segura.

### Fase 20 (375–384) — share, coordenadas e rota
- `cleanLabel`, `buildShareUrl`, `buildShareText` e `parseShareParams` rejeitam
  entradas inválidas; `buildShareUrl` retorna `""` e a UI evita copiar vazio.
- `parseCoords` aceita ponto e vírgula com decimal vírgula (ex.: `-23,55; -46,63`).
- Geocoding/rota ignoram origem/destino inválidos e escapam conteúdo no popup.
- Novo `test/share.test.js`.

### Fase 21 (385–394) — mapa
- Validação de alertas, postos, paradas, ponto temporário, posição do usuário e
  limites de `fitBounds`.
- Cores dos 8 alertas centralizadas em `ALERT_COLORS`.
- A verificação automatizada das referências HTML foi adicionada na Fase 25.

### Fase 22 (395–404) — postos e busca
- `debounce` em `utils.js` com `pending`, `cancel` e `flush`; busca de postos
  usa debounce e cancela ao limpar.
- Lista de postos renderizada com `DocumentFragment`.
- Novo `test/utils.test.js` cobre debounce e utilitários.

### Fase 23 (405–414) — viagem
- `remainingKm`, `remainingTimeSec` e `simulationMultiplier` em `tripMath.js`.
- `trip.js` ganhou `onComplete`; `main.js` usa o multiplicador e registra a
  viagem concluída no callback.
- Testes de limites de velocidade, relógio, pausas e distância restante.

### Fase 24 (415–424) — alertas
- `alertDistanceKm`, `filterAlerts` com raio e `sortAlertsByDistance`.
- `alertStats.expiringSoon` não conta alertas já expirados.
- Seletor `alert-sort` (prioridade/recência/distância) na lista de alertas.
- Testes de raio, ordenação, expiração e distância.

### Fase 25 (425–434) — acessibilidade
- Skip link "Pular para o conteúdo" e `<main id="main-content" tabindex="-1">`.
- `#route-status` recebe foco após sucesso/erro de rota; toast com
  `aria-atomic="true"`.
- CSS de skip link e foco para `main`/status; `traceTo` usa `setBusy` e sempre
  libera o botão.
- Novo `test/markup.test.js` valida skip link, IDs únicos, referências
  `getElementById`, manifest e fluxo `SKIP_WAITING` do service worker.

### Fase 26 (435–444) — documentação e verificação
- README atualizado com armazenamento seguro, saneamento, ordenação de alertas,
  acessibilidade e 156 testes.
- PROGRESSO atualizado até a MT444.
- Verificação final: 156 testes passando, build OK, 116 IDs únicos no HTML,
  112 referências `getElementById` existentes, manifest JSON válido e sem BOM
  nos arquivos editados.

## Rodada 9 (Microetapas 445+)

### Fase 27 — armazenamento consistente
- `car.js`, `map.js` e `data.js` passaram a usar `readJson`, `readText`,
  `writeJson` e `removeKey` de `storage.js`.
- `savePrefs` retorna sucesso; exportação ignora JSON inválido; importação e
  limpeza usam os helpers seguros.
- Novo `test/robustness.test.js` cobre storage bloqueado, quota e exportação.

### Fase 28 — backup v3
- `DATA_VERSION = 3`; `evrc.lastRoute` entrou em `DATA_KEYS` e `DATA_LABELS`.
- `sanitizeBackupData` valida a última rota e `describeBackup` trata chave única.

### Fase 29 — tema automático
- Ciclo `escuro → claro → automático`; o modo automático segue
  `prefers-color-scheme` e reage a mudanças do sistema.
- `data-theme-pref`, rótulo e `aria-pressed` do botão de tema atualizados;
  `sanitizeTheme` aceita `"auto"`.

### Fase 30 — utilitários
- `distanceKm` rejeita coordenadas inválidas; `formatDuration` corrige o carry
  de 60 minutos; `chargingEnergyKwh` limita percentuais e ignora inversão.

### Fase 31 — geometria da rota
- `buildRouteIndex` descarta coordenadas inválidas; projeção e `pointAtKm`
  usam a rota limpa; paradas e postos próximos validam entradas.
- `reprojectStops` não propaga `Infinity` para a UI.

### Fase 32 — postos
- `normalizeBbox`, busca, score, ordenação e popups validam dados e escapam
  HTML; `parsePower(null)` e `normalize(null)` são seguros.

### Fase 33 — popup de paradas
- `stopPopupHtml` extraído para `js/routeInfo.js`, com escape e fallback.
- `geocode` e `traceRoute` toleram respostas inválidas e destino ausente;
  `escapeHtml` aceita `null`/`undefined`.

### Fase 34 — silenciar alertas
- Silenciar por 15 min (limite 1–120) persistido em `evrc.alertMute`.
- Botão `#btn-mute-alerts`, contagem regressiva e integração com
  `nearestAlert`; mute é limpo em “Apagar todos os dados”.

### Fase 35 — ciclo de vida da viagem
- `trip.js` valida geolocalização, rota, simulação e callbacks; `onComplete`
  não é chamado após parada; pause/resume e watch são protegidos.

### Fase 36 — acessibilidade
- `#car-info` virou `role="status" aria-live="polite"`; importação e
  checkboxes ganharam rótulos; testes de markup cobrem `aria-live`, labels e
  `type="button"`.

### Fase 37 — PWA e offline
- Service worker v5 adiciona `/offline.html` ao app shell, fallback de
  navegação e cache somente de respostas OK.
- Manifest ganhou `prefer_related_applications: false` e
  `launch_handler.client_mode = "navigate-existing"`; página offline mínima.

### Fase 38 — segurança de HTML
- Popups de postos, paradas e alertas escapam conteúdo e toleram função/listas
  inválidas; `speakAlert`, `alertPopupHtml`, `sortAlerts` e `alertStats`
  ignoram itens nulos ou de tipo desconhecido.
- `renderStops` escapa o número da parada no ícone do mapa.

### Fase 39 — renderização
- Listas de favoritos, rotas recentes, histórico e alertas usam
  `DocumentFragment`; lista de postos já usava fragmento.

### Fase 40 — estados vazios
- Lista de postos mostra “Nenhum posto encontrado com estes filtros.” e alertas
  mostram estado vazio por filtro; estilo `.empty-state` nos dois temas.

### Fase 41 — testes de regressão
- Novos casos para popup nulo, estatísticas/ordenação com itens inválidos,
  `escapeHtml(null)` e PWA/offline.
- Suíte passou de 156 para 184 testes.

### Fase 42 — documentação e verificação
- README atualizado com SW v5, `offline.html`, `routeInfo.js`, `alertMute` e
  184 testes.
- Verificação final: `npm.cmd test` com 184/184 passando e
  `npm.cmd run build` OK. O chunk lazy da rota (~552 kB) continua acima do
  limite de aviso do Vite, sem falhar o build.

## Rodada 10 (Microetapas 601+)

### Fase 43 - CI e repositório
- Workflow GitHub Actions com Node 20/22, testes, build e artifact `dist`.
- Dependabot para npm e GitHub Actions; repositório privado conectado ao remoto.

### Fase 44 - preferências e storage
- `sanitizePrefs` virou whitelist e não aceita mais chaves desconhecidas.
- `getCars` devolve cópias; `getCar`/`getUsefulRange` toleram chamada sem prefs.
- `writeJson` rejeita `undefined` e valores circulares sem gravar lixo.
- `exportData` passa pelo schema antes de exportar.

### Fase 45 - geocoding isolado
- `js/geocode.js` extraído de `route.js`, com timeout de 15 s e abort externo.
- Testes cobrem coordenadas, Nominatim, HTTP, JSON inválido e timeout.

### Fase 46 - rota, mapa e avisos
- Plano avisa bateria estimada na chegada; ordenação por rota pré-calcula a
  posição de cada posto.
- `sanitizeMapView` valida centro e zoom antes de restaurar o mapa.
- Rota retornada pelo LRM é validada; falhas de import assíncrono são tratadas.
- Resumo e histórico usam guards para tempo/carga ausentes.

### Fase 47 - performance do plano e documentação
- `planStops` reaproveita um único índice da rota e ignora alcance útil zero.
- README/PROGRESSO atualizados; suíte passou de 184 para 200 testes.

### Fase 48 - persistência de tema
- Tema passou a ser salvo como JSON em `evrc.theme`, compatível com backup.
- `js/theme.js` centraliza normalização, leitura e gravação; valores legados em
  texto puro são migrados automaticamente.
- Testes cobrem padrão, JSON válido, migração legada e storage bloqueado.

### Fase 49 - corridas de rota
- Token de requisição invalida callbacks antigos ao limpar ou traçar outra rota.
- Planejador revalida o token após carregar o módulo; `rebuildPlan` invalida
  planos em voo imediatamente.
- Botão de rota só é reativado pela requisição ainda atual, sem sobrescrever
  uma busca mais nova.

### Fase 50 - conectores OSM
- Tomadas marcadas como `no`, `none`, `false` ou `0` não entram mais na lista
  de conectores do posto.
- Teste cobre posto com CCS desativado, Type2 ativo e CHAdeMO zerado.

### Fase 51 - prefs no backup
- Exportação e importação passam as preferências pelo `sanitizePrefs` do carro,
  descartando chaves desconhecidas e normalizando valores.
- Testes cobrem limpeza de chave extra no export e no import.

### Fase 52 - coordenadas estritas
- `isValidLatLng` aceita apenas números finitos ou strings numéricas não vazias.
- Booleanos, arrays, objetos e strings em branco deixam de passar como 0,0.
- Testes cobrem strings com espaços, booleanos, arrays e objetos.

### Fase 53 - ETA de parada
- `stopEtaSeconds` retorna `null` quando `atKm` está ausente ou não é numérico.
- Testes cobrem `atKm` inválido e objeto de parada vazio.

### Fase 54 - recálculo e limpeza seguros
- `recalcTrip` ignora respostas antigas se a rota foi limpa ou substituída.
- `refreshCostUi` só redesenha paradas se a rota e os resultados ainda forem os
  mesmos após carregar o módulo de rota.
- Limpar rota não apaga mais uma rota nova traçada durante o carregamento.

### Fase 55 - links compartilhados
- `parseShareParams` rejeita coordenadas vazias ou só com espaços em vez de
  interpretá-las como `0,0`.
- Testes cobrem `lat`/`lng` vazios e com espaços.

### Fase 56 - favoritos acessíveis
- O item de favorito não é mais um botão contendo outro botão; apenas a área de
  informações ativa a rota, e o botão de remover permanece separado.
- Foco visível e cursor adicionados à área clicável do favorito.

### Fase 57 - movimento reduzido
- Atalhos e rolagens programáticas respeitam `prefers-reduced-motion: reduce`.

### Fase 58 - aviso de bateria por trecho
- O aviso de bateria baixa é rearmado quando a bateria estimada volta a ficar
  acima do mínimo de chegada, permitindo avisar em trechos posteriores.

### Fase 59 - estado de carregamento da rota
- O botão de rota permanece ocupado até a rota ser encontrada ou falhar, em vez
  de ser liberado assim que o cálculo começa.

### Fase 60 - rota base após fallback
- Quando o ajuste por postos falha ou expira, ou quando o novo plano não tem
  paradas, o mapa volta a desenhar a rota base em vez de manter a rota antiga.
- Respostas atrasadas da rota via postos não sobrescrevem mais o fallback.

### Fase 61 - retomada por coordenadas
- A última rota e links compartilhados usam as coordenadas salvas ao tocar em
  "Traçar rota", sem depender de geocodificação do rótulo.
- Editar o destino manualmente descarta a coordenada pendente.

### Fase 62 - limites de tarifa e importação
- A tarifa digitada é limitada a 10 R$/kWh também no estado em memória, sem
  divergir do valor sanitizado salvo.
- Importar um backup com substituição total agora também limpa o silenciamento
  de alertas, junto com as demais chaves do app.
- Teste novo cobre a limpeza do mudo no import replace.

### Fase 63 - trechos reais e busca de postos
- O maior trecho agora ignora paradas sem posto ou sem recarga, evitando dividir
  a autonomia em pontos onde o carro não vai carregar.
- A busca de postos usa token próprio: respostas antigas não sobrescrevem a
  busca mais recente e o estado ocupado não é liberado por engano.
- O filtro de alertas tolera valores inválidos sem quebrar a atualização.
- A cópia de fallback remove o textarea temporário mesmo quando o comando falha.
- Teste novo cobre paradas sem recarga na divisão dos trechos.

### Fase 64 - recálculo após desvio
- O recálculo invalida o índice antigo da rota base e atualiza a lista de postos
  com a nova rota assim que a rota é recalculada.
- Falhas no recálculo liberam a detecção de desvio para tentar de novo depois,
  em vez de deixar a viagem sem novas tentativas.

### Fase 65 - falhas de gravação e rota base
- O histórico informa quando a viagem não pôde ser gravada e quando a limpeza
  do histórico falha, em vez de mostrar uma mensagem de sucesso falsa.
- `addTrip` retorna se a gravação funcionou, coberto por asserções de teste.
- Se a rota base não puder ser redesenhada após um fallback, o app orienta a
  tocar em "Traçar rota" em vez de falhar em silêncio.
- O círculo de alcance ignora valores não finitos e acompanha a posição durante
  a viagem.

### Fase 66 - alertas, recentes e instalação
- Alertas reportados, removidos ou silenciados informam quando o navegador não
  consegue gravar a alteração, em vez de mostrar sucesso falso.
- Rotas recentes e a última rota salva também reportam falhas de limpeza, e a
  rota limpa avisa se o traçado do mapa não pôde ser apagado.
- A instalação PWA trata o prompt indisponível sem deixar a promise rejeitada
  sem tratamento.
- Teste novo cobre falhas de armazenamento em alertas e rotas recentes.

### Fase 67 - limpeza total e importação
- A limpeza total informa quando o navegador não consegue apagar alguma chave,
  em vez de recarregar como se tudo tivesse sido removido.
- A importação com substituição aborta antes de gravar se não conseguir limpar
  os dados antigos, evitando misturar backups.
- Teste de storage bloqueado cobre a limpeza total e a importação por substituição.

### Fase 68 - PWA relativa, deploy e robustez final
- HTML, manifest, service worker, offline e registro passaram a usar caminhos
  relativos; `vite.config.js` define `base: "./"`, validando root e subpasta.
- Workflow de GitHub Pages adicionado com testes, build e publicação de `dist/`,
  agora condicionado a `EVRC_PAGES_ENABLED` porque o plano atual não habilita
  Pages em repositório privado.
- `els.stopsList` declarado, eliminando o erro `innerHTML` no painel de paradas.
- Overpass ganhou limite total de 20 s (8 s por tentativa), evitando botão e
  status presos em "Buscando postos..." quando os endpoints não respondem.
- Testes cobrem referências `els.*`, prazo total do Overpass, markup relativo e
  texto duplamente codificado no HTML.
- Validação headless: PWA/offline em `/` e `/repo/`, geolocalização fake, rota,
  falha graciosa de postos e nenhuma exceção de JavaScript.

## Status final
Fases 1-26 concluídas (Microetapas 1-444), Rodada 9 (Fases 27-42) e Rodada 10
(Fases 43-68) concluídas. Suíte com 211 testes.

## Ponto de retomada
- Último commit: o da Fase 68 (ver `git log -1`).
- Mudanças da Fase 68 incluídas: PWA/deploy, `stopsList` e timeout do Overpass.
- Árvore de trabalho limpa; entrega publicada na branch `main`.
- Suíte com 211 testes passando; build OK.
- Auditoria concluída até a Fase 68.
