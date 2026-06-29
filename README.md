# Hama Designer

App de escritorio (Electron) para diseñar patrones de **hama beads** sobre una cuadrícula, con rueda cromática HSV completa.

## Arrancar

```bash
cd hama-designer
npm install      # descarga Electron
npm start
```

## Qué trae

**Tablero**
- Presets de pegboard: 14×14, 29×29, 57×57, o tamaño personalizado (hasta 200×200).
- Las cuentas se dibujan como anillos sobre un tablero con sus huecos, no como cuadritos planos.
- Zoom con los botones `+ / −` o con `Ctrl/Cmd + rueda del ratón`.

**Herramientas** (con atajo)
- `B` Lápiz · pinta con el color actual, arrastrando.
- `G` Relleno · bote de pintura (flood fill).
- `E` Borrar.
- `I` Pipeta · toma el color de una cuenta y vuelve al lápiz.
- `S` Selección · copiar, mover y pegar bloques (ver abajo).
- Vaciar tablero.

### Selección (copiar / mover / pegar)

Con la herramienta de selección activa:

- **Marquee**: arrastra para dibujar un rectángulo de selección (hormigas marchantes).
- **Mover**: presiona *dentro* de la selección y arrástrala. El bloque se "levanta" en una capa flotante y deja vacío su origen; suéltalo donde quieras.
- **Copiar / Cortar / Pegar**: `Ctrl/Cmd + C`, `X`, `V`. Lo pegado aparece flotando bajo el cursor; arrástralo y haz clic afuera (o `Enter`) para estamparlo.
- **Estampar vs reemplazar**: por defecto las celdas vacías del bloque **no** borran el destino (estampar). Mantén `Shift` al soltar/estampar para reemplazar el rectángulo completo, huecos incluidos.
- **`Esc`** cancela (un movimiento vuelve a su origen; un pegado se descarta). **`Supr`** vacía la selección.
- Cerca del borde el bloque se **recorta**, nunca se envuelve al otro lado.
- Cambiar de herramienta o guardar **confirma** automáticamente lo que esté flotando.

**Color**
- Dos modos en el panel (pestañas **Rueda / Paleta**):
  - **Rueda** · rueda HSV completa (ángulo = matiz, distancia = saturación) + slider de brillo, HEX editable y lectura RGB. Color libre, cualquier tono.
  - **Paleta** · catálogo de cuentas **Hama Midi reales** con código y nombre, buscable por código o nombre. Clic en una cuenta para pintar con ella.
- Bajo el muestrario se indica la cuenta del color actual (p. ej. `H05 · Red`, o `≈ H05` si es aproximada a una cuenta real).
- Paleta de **recientes** (clic para reusar).
- El catálogo vive en `src/beads.js` y es **editable**: corrige un hex, cambia un nombre o pega otra marca (Perler, Artkal, Nabbi).

**Conteo de cuentas (con códigos)**
- Lista cuántas cuentas necesitas de cada color, ordenadas por cantidad, mostrando **código y nombre** de la cuenta (`H05 Red`), con el total. Si el color no es exacto, aparece con `≈`.
- Clic en una fila para volver a seleccionar ese color; botón **⇄** para **reemplazar todas** las cuentas de ese color por el color actual.

**Vistas y operaciones de bloque**
- Toggle **Cuentas / Chart** (abajo): *Cuentas* muestra los anillos; *Chart* muestra cada celda con el **código de la cuenta** (como un patrón de punto de cruz).
- **Voltear ↔ / ↕** (en el rail) reflejan todo el tablero.
- Selección: copiar, mover y pegar bloques (ver más arriba).

**Trazar sobre una imagen**
- Botón **Trazar imagen…** (abajo a la izquierda) o **arrastra una imagen** sobre el lienzo.
- La referencia se coloca *debajo* de las cuentas y *encima* del tablero: pintas cuentas sobre ella para calcarla.
- Slider de **opacidad**, botón de **mostrar/ocultar** (👁) y **ajuste** Contener (respeta proporción, por defecto) ↔ Estirar (mapea la imagen exactamente a la cuadrícula).
- La referencia se guarda dentro del `.hama` para seguir trazando al reabrir. **No** aparece en el PNG exportado: el export sigue siendo el patrón limpio.

**Conteo de cuentas**
- Lista cuántas cuentas necesitas de cada color, ordenadas por cantidad, con el total. Clic en una fila para volver a seleccionar ese color.

**Idioma**
- Interfaz en **español, inglés, portugués, francés y alemán** (selector en la barra superior).
- Detecta el idioma del sistema la primera vez y **recuerda** tu elección.
- Los textos viven en `src/lang.js` y son **editables**: para añadir un idioma, copia un bloque y traduce los valores (las claves no se tocan).

**Archivo**
- Guardar / Abrir patrón en `.hama` (JSON plano: `cols`, `rows`, `board`, `grid`, `recents`, `ref`).
- **Exportar PNG** con cuatro modos (diálogo al pulsar Exportar):
  - **Cuadrícula** · cuadritos sólidos con rejilla, para armar el llavero cuenta por cuenta.
  - **Hama beads** · vista de cuentas (anillos con agujero), ideal para logo/mostrar la herramienta.
  - **Pixel art** · cuadritos sólidos sin rejilla, para compartir y remezclar.
  - **Chart** · rejilla con el **código de cada cuenta** en cada celda, para imprimir y seguir el patrón.
  - Casilla **Fondo transparente** (en hama, además perfora el agujero de cada cuenta) y **tamaño de celda** ajustable (1–48 px); pon 1 px para pixel art exacto.

**Atajos**
- `Ctrl/Cmd + Z` deshacer · `Ctrl/Cmd + Shift + Z` o `Ctrl/Cmd + Y` rehacer.
- `Ctrl/Cmd + S` guardar · `Ctrl/Cmd + O` abrir.

## Estructura

```
hama-designer/
├── package.json
├── main.js          proceso principal + IPC (guardar/abrir/exportar)
├── preload.js       puente seguro (contextIsolation)
├── build/
│   └── icon.png     ícono de la app (1024×1024)
└── src/
    ├── index.html
    ├── styles.css
    ├── lang.js      diccionario de idiomas (editable)
    ├── beads.js     catálogo de cuentas Hama (editable)
    └── renderer.js  cuadrícula, rueda, paleta, herramientas, historial, conteo
```

## Empaquetar binarios distribuibles

La app usa [electron-builder](https://www.electron.build/). Ya está configurado en `package.json` (targets, ícono en `build/icon.png`).

**Importante:** no se pueden compilar los tres sistemas desde una sola máquina (el `.dmg` de macOS necesita macOS, etc.). Cada `npm run dist` genera binarios **para el sistema donde lo corres**:

```bash
npm install
npm run dist        # binarios para tu sistema operativo actual → carpeta dist/
# o por plataforma (solo funciona en esa plataforma):
npm run dist:mac    # .dmg + .zip   (requiere macOS)
npm run dist:win    # .exe (instalador + portable)  (requiere Windows)
npm run dist:linux  # .AppImage + .deb              (requiere Linux)
npm run pack        # build sin empaquetar, para probar rápido
```

### Compilar los tres a la vez (recomendado para distribuir)

El repo incluye un workflow de GitHub Actions (`.github/workflows/release.yml`) que compila en macOS, Windows y Linux en paralelo:

1. Sube el proyecto a un repositorio de GitHub.
2. Crea y empuja un tag de versión:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. Actions compila los tres y **adjunta los instaladores a la página de Releases** automáticamente. La comunidad descarga el binario de su sistema sin tocar `npm`.

   (También puedes lanzarlo a mano desde la pestaña *Actions* → *Build & Release* → *Run workflow*, y bajar los binarios como *artifacts*.)

### Ícono

`build/icon.png` (1024×1024) es el ícono de la app; electron-builder genera de ahí los formatos de cada sistema. Reemplázalo por el tuyo cuando quieras — por ejemplo, **exporta tu logo desde la propia herramienta** (modo *Hama beads*, fondo transparente) y úsalo aquí.

### Abrir la app pese al aviso de seguridad

Como los binarios no están firmados (la firma requiere certificados de pago de Apple/Microsoft), la primera vez el sistema puede mostrar una advertencia de "desarrollador no identificado". Es normal y la app es segura; así se abre:

- **Windows:** si aparece "Windows protegió tu PC", pulsa **Más información** → **Ejecutar de todas formas**.
- **macOS:** si dice que no se puede abrir, ve a **Ajustes del Sistema → Privacidad y seguridad**, baja hasta el aviso de la app y pulsa **Abrir de todas formas**. (O haz **clic derecho sobre la app → Abrir** la primera vez.)
- **Linux (AppImage):** dale permiso de ejecución — `chmod +x Hama-Designer-*.AppImage` — y ábrelo con doble clic o desde la terminal.

### Notas

- `appId` está como `press.saudade.hamadesigner`; cámbialo si publicas bajo otra identidad.
- Firmar los binarios elimina los avisos de arriba, pero cuesta ~99 USD/año (Apple) y similar en Windows; para un proyecto comunitario gratuito normalmente no vale la pena.
