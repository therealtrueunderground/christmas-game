# Графика (от художника)

## Что уже работает без правок кода
Файлы в `public/assets/` сделаны ровно под `src/game/assets/manifest.ts`: те же пути, те же размеры кадров и порядок кадров.
Как только они лежат в `public/assets/`, `asset-inventory.json` их находит, и заглушки заменяются на графику.

| Файл | Кадры (как в manifest) |
| --- | --- |
| bg/workshop-floor.png 1920x1080 | весь цех одной картиной, за окнами ночь |
| bg/windows-frame.png 1920x320 | верх цеха с ПРОЗРАЧНЫМИ стёклами (под него можно ставить погоду) |
| props/christmas-tree.png 192x256 | ёлка |
| props/stations-sheet.png 128x128 | workbench, packing-table, snow-pile, motor-normal, motor-overheated, motor-cooled, mouse-hole |
| sprites/nutcracker.png 64x96 | idle, walk-1, walk-2, walk-3, roll-1, roll-2, throw-1, throw-2 |
| sprites/mice.png 64x64 | thief, saboteur, slip, stun |
| sprites/mouse-king.png 128x128 | walk, scepter-windup, dash, stun |
| sprites/toys.png 48x48 | rabbit, locomotive, red-wagon, wrapped-gift, golden-dombra, ornament-yurt, karaganda-coal |
| sprites/clients.png 96x96 | calm, impatient, angry, happy |
| ui/panel-frames.png 96x96 | order-frame, snow-icon, action-icon, complete-icon |

Звуки и музыка лежат отдельно, в `public/assets/audio/` (источники в README проекта).

## Что стоит поменять в коде
1. **Позиции станций.** На `workshop-floor.png` верстак, лента, стол упаковки, стеллажи, ёлка, котёл и норы уже нарисованы.
   Координаты из картины — `docs/art/level_1080.json` (стены/коллизии, зона снега, точка привода, норы, путь ленты).
   Перенеси их в `src/sim/layout.ts`, а спрайты станций, которые уже есть на фоне (workbench, packing-table, snow-pile, mouse-hole, tree), не рисуй поверх — рисуй только мотор (motor-*).
2. **Пиксели:** в конфиге Phaser `pixelArt: true`, `roundPixels: true`.
3. **Масштаб (по желанию):** в полном паке (`full_art_pack.zip`) персонажи крупнее и детальнее — Щелкунчик 160x160, король 224x224, мышь 96x96, клиенты 192x192, плюс 5 разных клиентов, мышь-диверсант, погода за окном (день/ночь/рассвет/закат, сияние, метель, салют), отдельный фон 1920x1280, `level.json`, `animations.json`. Чтобы перейти на них — поменять размеры в manifest.ts (и тест tests/assets.test.ts).

Арт-библия: https://claude.ai/artifact/KbPr44XV2AdDDEDrTaT53b
