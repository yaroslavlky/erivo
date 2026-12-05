# Erivo Landing

Лендинг на React, Rsbuild, Tailwind CSS и DaisyUI. За основу взята версия `erivo-landing (1)/site` из «Загрузок». Английская страница доступна по `/`, русская по `/ru/`.

```sh
cd landing
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

Команды dev и preview запускают сервер на [localhost:4173](http://127.0.0.1:4173/).

Секции находятся в `src/pages/landing/`, общие компоненты в `src/components/`, словари в `src/shared/i18n/`. Rsbuild рендерит обе версии в HTML при сборке.

Разметка, изображения и анимации перенесены из оригинала. Браузер загружает оригинальный скомпилированный Tailwind CSS и DaisyUI из `public/assets/css/style.css`. Исходник стилей сохранён в `src/app/styles/globals.css`.

Публикуйте содержимое `dist/` на статическом хостинге. Публичный адрес можно задать при сборке. Он используется в canonical, hreflang, Open Graph, robots.txt и sitemap.xml.

```sh
LANDING_URL=https://yaroslavlky.github.io/erivo/ npm run build
```

Пуш в `main` с изменениями в `landing/` запускает `.github/workflows/landing.yaml`: workflow собирает лендинг и публикует `landing/dist` в GitHub Pages. Адрес сайта можно переопределить переменной репозитория `LANDING_URL`.
