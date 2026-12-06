<div align="center">

<img src=".github/readme/banner.webp" alt="Щелкунчик и фабрика подарков — Щелкунчик со снежком в руке на фоне новогодней фабрики игрушек" width="100%">

**Лепи снег, сбивай мышей, выдавай подарки — и одолей Мышиного Короля.**

![Phaser 3](https://img.shields.io/badge/Phaser-3.90-c8342c?style=flat-square) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-1d1426?style=flat-square&logo=typescript&logoColor=ffd45a) ![Платформы](https://img.shields.io/badge/браузер_·_Android-игра-ffd45a?style=flat-square) ![Языки](https://img.shields.io/badge/қазақша_·_русский_·_English-3_языка-7bd36a?style=flat-square)

**[Играть в браузере](https://therealtrueunderground.github.io/christmas-game/)** · **[Запустить у себя](#как-запустить)** · **[Скачать APK](https://github.com/therealtrueunderground/christmas-game/releases/latest)**

<img src=".github/readme/gameplay.webp" alt="Уровень «Мышиный Король» вдвоём: красный Щелкунчик катает ком, синий идёт к столу, Король заносит меч, на полу лужа и лёд" width="860">

</div>

<table>
<tr>
<td align="center" width="25%"><img src="public/assets/fx/snowball.png" width="48" alt=""><br><b>Живой снег</b><br><sub>ком, сугроб, лужа, лёд и пар — у каждого своя роль</sub></td>
<td align="center" width="25%"><img src="public/assets/toys/gift_box.png" width="48" alt=""><br><b>Фабрика в ритме</b><br><sub>собери, упакуй в такт, отдай в окно, пока клиент ждёт</sub></td>
<td align="center" width="25%"><img src=".github/readme/miner.png" width="48" alt=""><br><b>Привет из Караганды</b><br><sub>шахтёр в очереди, золотой уголёк, терриконы за окном</sub></td>
<td align="center" width="25%"><img src="public/assets/ui/icon_heart.png" width="48" alt=""><br><b>Три сердца</b><br><sub>три смены, Мышиный Король и бесконечный режим</sub></td>
</tr>
</table>

---

## О чём игра

Ты Щелкунчик на фабрике игрушек. Берёшь детали из ящика, собираешь игрушку на верстаке, лента везёт её к столу, там упаковываешь подарок в ритм и отдаёшь его в окошко, пока клиент не устал ждать.

Мешают мыши Мышиного Короля: тащат игрушки с ленты и ломают привод. В последней смене приходит и сам Король. Победишь его — в открытое окно заглянет Аяз Ата, заберёт подарки и развезёт их детям.

За восемь подвигов дают трофеи: они появляются в углу экрана прямо в игре и собираются в разделе «Трофеи» рядом с «Рекордами». Три трофея открывают золотые снежки, победа над Королём — корону Щелкунчику; обе награды включаются и выключаются там же. После смены кнопка «Поделиться» сохраняет открытку с рангом, очками, спасёнными игрушками и трофеями.

<div align="center">

<img src=".github/readme/phone.webp" alt="Игра на телефоне: стик слева, кнопки подарка и снежка справа" width="560">

</div>

## Как запустить

**В браузере** — [therealtrueunderground.github.io/christmas-game/](https://therealtrueunderground.github.io/christmas-game/), ничего ставить не нужно. Игра сама выкладывается туда после каждого слияния в `main`. На телефоне её можно добавить на домашний экран (в Safari: «Поделиться» → «На экран „Домой“»), тогда она открывается с иконкой и без строки браузера. Это самый простой способ поиграть на iPhone.

**Windows:** дважды кликни `play.cmd` в папке игры. Скрипт сам поставит Node.js через winget, если его нет, при первом запуске установит пакеты, запустит локальный сервер и откроет игру в браузере. Чтобы выключить игру, закрой окно скрипта.

**Любая система** с Node.js `^22.12.0 || >=24.0.0` — одна команда, она тоже ставит пакеты и открывает браузер:

```sh
npm start
```

Игра сама выбирает язык по устройству: казахский, русский или английский, для остальных — английский. Поменять можно в «Настройках».

В браузере открой «Настройки → Управление», чтобы поменять клавиши обоих игроков; кнопки мыши тоже можно назначить. Мышью целятся курсором, а левая кнопка по умолчанию бросает снежок. Игра запомнит их, а в разделе «Как играть» покажет текущую раскладку.

| Команда | Что делает |
| --- | --- |
| `npm test` | тесты игровой логики |
| `npm run verify` | проверка типов, тесты и сборка — запускаем перед каждым мержем |
| `npm run build` | сборка в `dist/` (около 8 МБ, из них 1,2 МБ звук) для любого статического хостинга или itch.io |
| `npm run android:apk` | debug-APK: `android/app/build/outputs/apk/debug/app-debug.apk` |

**Android** 7.0 и новее. Готовый `Nutcracker-and-the-Gift-Factory.apk` лежит в [последнем релизе](https://github.com/therealtrueunderground/christmas-game/releases/latest), его собирает GitHub Actions по тегу `v*`. Для локальной сборки нужны JDK 21 и Android SDK 36 с Build Tools 36.0.0. На телефоне приложение называется «Щелкунчик и фабрика подарков», если система на русском, и Nutcracker and the Gift Factory на других языках.

**iPhone и iPad** с iOS 15 и новее, отдельным приложением. GitHub Actions собирает неподписанный `Nutcracker-and-the-Gift-Factory.ipa` на macOS по тегу `v*` и кладёт его в релиз. Apple запускает только подписанные приложения, поэтому `.ipa` ставится через [Sideloadly](https://sideloadly.io) с Windows или macOS: подключи iPhone кабелем, войди своим Apple ID, и Sideloadly подпишет и установит игру. С бесплатным Apple ID приложение работает 7 дней, потом его надо поставить заново. Перед первым запуском включи на iPhone «Режим разработчика» (Настройки → Конфиденциальность и безопасность) и разреши свой Apple ID в «Настройки → Основные → VPN и управление устройством». Локально iOS-проект обновляет `npm run ios:sync`, а собрать его можно только в Xcode на Mac.

## Чьё это всё

| Что | Откуда | Лицензия |
| --- | --- | --- |
| Код | наша команда | — |
| Движок | [Phaser 3](https://phaser.io) | MIT |
| Графика (`public/assets/`) | нарисована нашей командой для этой игры | — |
| Шрифт Tiny5 (`public/assets/fonts/game.ttf`) | [Gissio/font_tiny5](https://github.com/Gissio/font_tiny5) через [Google Fonts](https://fonts.google.com/specimen/Tiny5) | SIL OFL 1.1, текст лицензии в `public/assets/fonts/OFL.txt` |

### Звуки и музыка

Все файлы лежат в `public/assets/audio/`. Мы обрезали тишину в начале и выровняли громкость.

| Файл | Что это | Откуда | Автор | Лицензия |
| --- | --- | --- | --- | --- |
| `music-workshop.mp3` | Jingle Bells 3 | [incompetech.com](https://incompetech.com/music/royalty-free/music.html) | Kevin MacLeod | CC BY 4.0 |
| `music-king.mp3` | Holiday Weasel | [incompetech.com](https://incompetech.com/music/royalty-free/music.html) | Kevin MacLeod | CC BY 4.0 |
| `roll.mp3` | footstep_snow_001 | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | Kenney | CC0 |
| `throw.mp3` | swish-9 | [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack) | artisticdude | CC0 |
| `hit.mp3` | impactSoft_medium_001 | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | Kenney | CC0 |
| `steam.mp3` | steam hisses, Marker #1 | [Steam release sounds](https://opengameart.org/content/steam-release-sounds) | bart | CC0 |
| `freeze.mp3` | ice | [Ice spells](https://opengameart.org/content/ice-spells) | bart | CC0 |
| `pack.mp3` | bookFlip3 | [RPG Audio](https://kenney.nl/assets/rpg-audio) | Kenney | CC0 |
| `pickup.mp3` | drop_002 | [Interface Sounds](https://kenney.nl/assets/interface-sounds) | Kenney | CC0 |
| `deliver.mp3` | pleasing-bell | [Pleasing Bell Sound Effect](https://opengameart.org/content/pleasing-bell-sound-effect) | Spring Spring | CC0 |
| `fail.mp3` | jingles_STEEL00 | [Music Jingles](https://kenney.nl/assets/music-jingles) | Kenney | CC0 |
| `king-laugh.mp3` | laugh-evil-1 | [Evil Laugh](https://opengameart.org/content/evil-laugh) | AntumDeluge | CC0 |
| `win.mp3` | jingles_STEEL02 | [Music Jingles](https://kenney.nl/assets/music-jingles) | Kenney | CC0 |

Для музыки CC BY требует указать автора. Строка, которую мы пишем и здесь, и на экране «Авторы» в игре:

> "Jingle Bells 3", "Holiday Weasel" Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License. http://creativecommons.org/licenses/by/4.0/
