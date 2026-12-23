# Corte · editor de vídeo

Editor de vídeo para el móvil inspirado en CapCut. Funciona en el navegador (PWA) y todo se procesa en tu dispositivo: tus vídeos no se suben a ningún servidor.

## Qué incluye
- Todo entra tal cual: sin zoom, transiciones, animaciones, filtros ni fondo desenfocado. Los efectos solo se aplican cuando tú los eliges.
- Línea de tiempo con cabezal central: pista principal, superposiciones (textos, stickers, vídeo sobre vídeo, tarjeta de canción) y pistas de audio. Pellizca para hacer zoom.
- Toca para elegir, arrastra los tiradores para recortar (la vista previa enseña el punto exacto del corte) y mantén pulsado un clip para cambiarlo de sitio, o un texto o un audio para moverlo. En la vista previa: un dedo mueve, dos dedos o una esquina cambian el tamaño y giran.
- En ordenador: arrastra archivos a la ventana, rueda para avanzar (Ctrl + rueda, zoom) y teclado: Espacio, S (dividir), Supr, Ctrl+Z / Ctrl+Y, Ctrl+D (duplicar), flechas, Inicio y Fin.
- Dividir, recortar con tiradores, mover, duplicar, reordenar, deshacer y rehacer.
- Velocidad (0,25×–4×), volumen hasta 200 %, fundidos de entrada y salida, silenciar, extraer audio, congelar fotograma.
- Música estilo Instagram: 12 listas de éxitos que se renuevan a diario (Top, TikTok, España, Mundo, Latino, Reguetón, Pop, Rap, Dance, Rock, R&B y K-pop), búsqueda mientras escribes con sugerencias desde la primera letra (Deezer; también iTunes en ordenador y iPad), música sin copyright (Openverse, canciones completas con licencia CC), tus archivos y voz en off. Sticker de canción.
- Selector de fragmento: desliza la onda, toca cualquier punto, arrastra el cabezal o recorre la canción entera con la tira de abajo; los tiradores cambian cuánto suena.
- Quitar el fondo de las fotos, en la pista principal o superpuestas, y elegir qué se ve detrás: un color, la propia foto desenfocada u otra foto. Se hace en tu dispositivo: la foto no sale de él. La primera vez se descarga el recortador (31 MB) y después funciona sin conexión.
- Textos con 12 fuentes, estilos (contorno, subtítulo, caja, neón…), animaciones de entrada y salida (incluida máquina de escribir).
- 14 filtros, 10 ajustes (brillo, contraste, saturación, temperatura, matiz, luces, sombras, desvanecer, viñeta, nitidez), zoom lento (Ken Burns), encuadre, rotación y volteo.
- 9 transiciones, 8 formatos: los de Instagram (historia o reel 9:16, publicación 4:5 y 3:4, cuadrada 1:1 y horizontal 1,91:1), 16:9, 4:3 y 21:9; fondo de color, desenfocado o con una foto.
- Flujo rápido «Foto + canción».
- Exportación MP4 sin marca de agua: 720p, 1080p, 2K o 4K; 24–60 fps; H.264 o HEVC; audio AAC hasta 320 kbps. Se renderiza fotograma a fotograma (no en tiempo real), así que no se pierden fotogramas. El proyecto toma los fotogramas por segundo del primer vídeo que importes.
- «Copia directa»: si la imagen del vídeo no se ha tocado (solo música, volumen o recorte en un fotograma clave), los fotogramas originales se copian sin recomprimir, HDR incluido.
- Proyectos guardados en el dispositivo y funcionamiento sin conexión (salvo la búsqueda de música).

## Publicarla en GitHub Pages
1. Crea un repositorio nuevo en GitHub (por ejemplo `corte`).
2. Sube **el contenido** de esta carpeta (index.html, manifest.webmanifest, sw.js, .nojekyll y las carpetas `js`, `bg`, `vendor` e `icons`) a la raíz del repositorio.
3. En el repositorio: Settings › Pages › Source: «Deploy from a branch», rama `main`, carpeta `/ (root)`. Guarda.
4. En un minuto estará en `https://TU_USUARIO.github.io/corte/`.

## Actualizar una versión ya publicada
Sube de nuevo todos los archivos encima de los anteriores. La app instalada se actualiza sola la próxima vez que la abras con conexión. Si cambias algo por tu cuenta, sube también el número de `CACHE` en `sw.js` (por ejemplo `corte-v6`); si no, los móviles seguirán usando la copia guardada.

## Instalarla en el iPhone
Abre la dirección en Safari › botón Compartir › «Añadir a pantalla de inicio».

## Versión dentro de Claude
También hay una copia que se abre dentro de la app de Claude: edita y exporta igual (el vídeo se guarda con el menú de compartir), pero sin búsqueda de música online ni voz en off, porque ahí la página no puede conectarse a otros servicios ni usar el micrófono. Para todo, usa la versión de GitHub Pages.

## Requisitos
- iPhone con iOS 26 o posterior para la exportación de máxima calidad (WebCodecs). En versiones anteriores la app usa un modo compatible en tiempo real.
- Para quitar fondos: iOS 17 o posterior, o un navegador de ordenador con WebGL 2.
- En ordenador: Chrome o Edge recientes. Los vídeos HEVC del iPhone necesitan un equipo que sepa descodificarlos; si no puede, la app avisa y permite añadirles música con «Copia directa».

## Consejos de calidad
- Al importar desde Fotos, si el selector muestra «Opciones», elige el formato «Actual» para recibir el archivo original.
- Para Instagram: 1080p · 30 fps (la calidad ya viene al máximo) y, en Instagram, activa «Subir con la calidad más alta».
- En iPhone la búsqueda usa solo Deezer: Apple no deja consultar iTunes desde el navegador del iPhone (redirige a la app Música). Esos fragmentos son MP3 a 128 kbps; si quieres más calidad de sonido, importa tu propio audio.
- Los fragmentos de iTunes y Deezer son vistas previas de 30 s para uso personal; Instagram puede silenciar audio con derechos. La pestaña «Sin copyright» trae música con licencia Creative Commons (revisa si pide atribución).

## Cómo suena
En iPhone, iPad y Safari el sonido de la edición sale por un `<audio>` normal, igual que cualquier canción de una web: suena aunque el iPhone esté en silencio y no se queda mudo al volver a la app. Antes salía por Web Audio, que en iPhone puede enmudecer sin avisar. En el resto de navegadores se sigue usando Web Audio. El vídeo exportado no depende de esto.

## Archivos
- `index.html` pantallas y estilos, y la primera imagen (tus proyectos, tal como quedaron la última vez) · `js/app.js` arranque y pantalla de inicio · `js/editor.js` abrir y cerrar proyectos; se carga, con todo lo demás, en cuanto se ve la pantalla de inicio.
- `js/core.js` estado, modelo, historial y almacenamiento · `js/sound.js` todo lo que suena · `js/media.js` importación y análisis · `js/render.js` compositor · `js/gl.js` filtros con WebGL · `js/player.js` vista previa · `js/timeline.js` línea de tiempo · `js/ui.js` y `js/panels.js` interfaz · `js/kit.js` piezas de interfaz · `js/music.js` música · `js/fragment.js` selector de fragmento · `js/cut.js`, `js/cut.worker.js` y `js/cut.engine.js` quitar el fondo · `js/export.js` exportación · `vendor/mediabunny.min.mjs` librería Mediabunny 1.66.5 (MPL-2.0, licencia en `vendor/MEDIABUNNY-LICENSE.txt`) para leer y escribir MP4.
- `bg/` red neuronal IS-Net «general use» de Xuebin Qin y otros (proyecto DIS), con licencia Apache 2.0 (`bg/LICENSE-IS-NET.txt`). Los pesos se han convertido a 6 bits y van en los píxeles de `1.png` y `2.png` (por eso parecen ruido); son dos para que GitHub los acepte desde la web.
