# Escáner de cartas Riftbound

App web para el celular: reconoce la carta con la cámara, por la ilustración y el código impreso, y muestra datos y precio de TCGplayer. Se instala desde el navegador, sin tienda de aplicaciones.

## Publicarla (una sola vez, gratis)

1. Creá una cuenta en github.com y un repositorio nuevo, **público**, sin agregar archivos.
2. En el repositorio: **Settings > Pages > Source: GitHub Actions**.
3. Descomprimí el zip. En el repositorio tocá **uploading an existing file** y arrastrá **todo lo que hay dentro** de la carpeta `escaner-cartas`. Confirmá con **Commit changes** en la rama `main`.
4. Fijate que se haya subido la carpeta `.github`. En Mac está oculta: se muestra con Cmd + Shift + punto. Si falta, usá **Add file > Create new file**, poné de nombre `.github/workflows/publicar.yml` y pegá el contenido de ese archivo.
5. En la pestaña **Actions** esperá la tilde verde. La dirección queda en **Settings > Pages**: `https://TU-USUARIO.github.io/TU-REPOSITORIO/`.
6. Abrila en el celular, aceptá la cámara y elegí **Agregar a pantalla de inicio**.

Los precios se actualizan solos una vez por día. Para hacerlo a mano: **Actions > Actualizar precios y publicar > Run workflow**. GitHub pausa las tareas programadas si el repositorio pasa unos 60 días sin cambios; se reactivan desde esa misma pantalla.

## Probarla en la computadora

Con Node 22 y Python instalados:

    npm install
    node scripts/bajar-datos.mjs
    node scripts/bajar-huellas.mjs
    python3 -m http.server 8000 --directory site

Abrí http://localhost:8000. En el celular la cámara solo funciona con la versión publicada, porque necesita https.

## Qué hay en cada archivo

| Archivo | Para qué |
|---|---|
| `site/js/app.js` | Pantallas, cámara y navegación |
| `site/js/lector.js` | Recorte de la imagen y lectura del texto |
| `site/js/codigo.js` | Pasa el texto leído a una carta |
| `site/js/imagen.js` | Reconoce la carta por la ilustración |
| `site/js/obrero.js` | Hace esa comparación en segundo plano |
| `site/js/coleccion.js` | Colección guardada en el teléfono |
| `site/estilo.css` | Aspecto |
| `scripts/bajar-datos.mjs` | Descarga diaria de cartas y precios |
| `scripts/bajar-huellas.mjs` | Calcula la huella de cada ilustración |
| `pruebas/` | Pruebas automáticas (`npm test`) |

## Límites

- Con el código solo no se puede saber si la carta es foil: se elige en la ficha.
- La firmada se distingue por un asterisco chico que puede no leerse. Cuando hay varias versiones del mismo número, la app las muestra todas.
- La colección vive en el navegador de ese teléfono. Usá **Guardar una copia** cada tanto.
- Datos: TCGCSV, copia diaria de TCGplayer. Revisá las condiciones de uso de ambos antes de difundir la app o cobrar por ella.
