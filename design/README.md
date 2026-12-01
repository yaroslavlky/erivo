# ERIVO — фирменные ассеты

Логотип векторизован из исходного PNG программно: `potrace` трассирует увеличенную
в 3 раза маску, поэтому кривые гладкие, а не собранные вручную. Все SVG — контурные,
без встроенных шрифтов и растровых вставок. PNG, favicon и аватары отрендерены из
этих же SVG через CairoSVG.

Открыть галерею: [preview.html](preview.html).

## Структура

```
design/
├── source/
│   └── erivo-logo-original.png     исходник (белый логотип на чёрном)
├── tools/
│   └── build_assets.py             скрипт сборки всех ассетов
├── assets/
│   ├── svg/                        векторные версии
│   ├── png/                        растровые экспорты (прозрачный фон)
│   ├── favicon/
│   └── social/
├── preview.html
└── README.md
```

## SVG

| Файл | Композиция | Цвет |
| --- | --- | --- |
| `svg/erivo-logo-white.svg` | знак + надпись, вертикально | белый, прозрачный фон |
| `svg/erivo-logo-black.svg` | знак + надпись, вертикально | чёрный, прозрачный фон |
| `svg/erivo-logo-currentcolor.svg` | знак + надпись, вертикально | `currentColor` |
| `svg/erivo-logo-horizontal-*.svg` | знак слева, надпись справа | белый / чёрный / `currentColor` |
| `svg/erivo-icon-*.svg` | только знак (глаз + звезда) | белый / чёрный / `currentColor` |
| `svg/erivo-wordmark-*.svg` | только надпись ERIVO | белый / чёрный / `currentColor` |
| `svg/erivo-logo-white-on-dark.svg` | вертикальный логотип | белый на фоне `#0B0B0F` |
| `svg/erivo-logo-black-on-light.svg` | вертикальный логотип | чёрный на белом |
| `svg/erivo-icon-white-on-dark.svg` | знак | белый на фоне `#0B0B0F` |
| `svg/erivo-icon-black-on-light.svg` | знак | чёрный на белом |

`currentColor` — лучший вариант для интерфейса: цвет наследуется от CSS.

```html
<img src="assets/svg/erivo-logo-white.svg" alt="ERIVO" width="240">
```

```css
.logo { color: var(--brand); } /* перекрашивает currentColor-версию */
```

`currentColor` работает только при инлайне или внутри другого SVG. В `<img>` он
превратится в чёрный, поэтому для картинок берите явные `white` / `black` файлы.
Содержимое `erivo-logo-currentcolor.svg` можно вставить в разметку целиком: в файле
нет `id`, конфликтов не будет.

## PNG

Все PNG с суффиксом `white` / `black` лежат на **прозрачном** фоне.

| Серия | Размеры |
| --- | --- |
| `png/erivo-logo-white-*.png`, `black-*` | 2048, 1024, 512 px по ширине |
| `png/erivo-logo-horizontal-*.png` | 2048, 1024 px |
| `png/erivo-icon-*.png` | 1024, 512, 256, 128 px |
| `png/erivo-wordmark-*.png` | 2048, 1024 px |
| `png/erivo-logo-white-on-dark-2048.png` | с подложкой `#0B0B0F` |
| `png/erivo-logo-black-on-light-2048.png` | с белой подложкой |
| `png/erivo-icon-*-on-*-1024.png` | знак с подложкой |

Белый PNG на белой странице не виден — это нормально, фон прозрачный. Для писем и
превью берите версии `on-dark`.

## Favicon

```
assets/favicon/
├── favicon.svg            адаптивный: тёмный на светлой теме, белый на тёмной
├── favicon.ico            16 / 32 / 48 / 64 px, прозрачный, чёрный знак
├── favicon-white.ico      то же для тёмных панелей
├── favicon-16/32/48/64.png
├── apple-touch-icon.png   180 px, тёмный фон
├── icon-192.png           PWA, тёмный фон
└── icon-512.png           PWA, тёмный фон
```

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

`favicon.svg` использует `prefers-color-scheme` и сам подстраивается под тему браузера.

## Соцсети

`social/erivo-avatar-dark-1024.png` и `erivo-avatar-light-1024.png` — квадратные
аватары с полями; есть версии 512 px.

## Перегенерация

```bash
sudo apt install potrace            # или brew install potrace
uv pip install pillow numpy cairosvg
python design/tools/build_assets.py # POTRACE=/path/to/potrace при необходимости
```

Скрипт читает `design/source/erivo-logo-original.png`, заново трассирует знак,
надпись и полный логотип и перезаписывает `design/assets`. Промежуточные файлы
складываются в `design/.build` (в git не нужны).

## Границы использования

Минимальная ширина: 160 px для вертикального логотипа, 120 px для знака, 240 px для
горизонтального. Меньше — используйте favicon. Охранное поле — не менее половины
высоты звезды; фон под прозрачным логотипом должен быть однородным. Не растягивайте
пропорции, не добавляйте обводки и тени, не меняйте расположение звезды.
