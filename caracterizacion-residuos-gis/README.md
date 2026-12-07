# Caracterización de Residuos Sólidos (ECRS) con mapa de muestreo

Aplicación web 100 % frontend (HTML5, CSS3 y JavaScript) para realizar un Estudio de Caracterización de Residuos Sólidos: ubica los puntos de muestreo en un mapa, registra los pesos diarios por categoría y obtiene GPC, composición física, densidad y emisiones evitadas, con exportación a CSV, PNG y PDF.

## Funciones

- Mapa Leaflet + OpenStreetMap: clic para crear puntos (M-01, M-02…) con latitud y longitud automáticas, tipo (vivienda, comercio, institución), estrato (Alto, Medio, Bajo, Comercial) y habitantes o generadores.
- Marcadores por color de estrato y popup con el resumen de generación.
- Ingreso manual por punto y día (Día 0 a Día 7) de 8 categorías de residuos, con volumen opcional del recipiente en L o m³.
- Importación masiva por CSV y descarga de plantilla.
- Casilla «Descartar Día 0 (día de estabilización)» activa por defecto.
- Dashboard: KPI, gráfico de dona (composición), barras (GPC por estrato) y tablas por punto y por tipo de residuo.
- Exportación: CSV, PNG de gráficos y reporte técnico en PDF.
- Los datos se guardan en el `localStorage` del navegador (no hay servidor).

## Estructura

```
caracterizacion-residuos-gis/
├── index.html
├── streamlit_app.py          # envoltorio para Streamlit Community Cloud
├── requirements.txt          # dependencias de Streamlit
├── .streamlit/config.toml    # tema verde
├── css/styles.css
├── js/
│   ├── app.js          # mapa, formularios, dashboard
│   ├── calculator.js   # motor de cálculo
│   └── exporters.js    # CSV, PNG y PDF
├── data/waste_factors.json   # densidades, aprovechamiento y factores CO2e
├── examples/muestra_campo.csv
└── README.md
```

## Publicar en GitHub Pages

1. Crea una cuenta en [github.com](https://github.com) si no tienes una.
2. Pulsa **New repository**, ponle el nombre `caracterizacion-residuos-gis`, déjalo en **Public** y crea el repositorio.
3. Sube los archivos. Opción A, desde el navegador: **Add file → Upload files**, arrastra la carpeta completa (manteniendo `css/`, `js/`, `data/` y `examples/`) y pulsa **Commit changes**. Opción B, desde la terminal:
   ```bash
   cd caracterizacion-residuos-gis
   git init
   git add .
   git commit -m "ECRS inicial"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/caracterizacion-residuos-gis.git
   git push -u origin main
   ```
4. En el repositorio entra a **Settings → Pages**.
5. En **Build and deployment**, elige **Source: Deploy from a branch**, rama `main` y carpeta `/ (root)`, y pulsa **Save**.
6. Espera uno o dos minutos. La app quedará en `https://TU_USUARIO.github.io/caracterizacion-residuos-gis/`.

Para probar en local, sirve la carpeta con HTTP (por ejemplo `python3 -m http.server 8000`) y abre `http://localhost:8000`. Si abres `index.html` directamente con `file://`, el navegador bloquea la lectura de `data/waste_factors.json` y la app usa valores de respaldo equivalentes.

## Publicar en Streamlit Community Cloud (share.streamlit.io)

Streamlit necesita una app en Python, por eso el repositorio incluye `streamlit_app.py`: lee `index.html`, `css/`, `js/` y `data/` y los muestra dentro de Streamlit. La herramienta sigue siendo 100 % frontend; Python solo la sirve.

1. Sube el repositorio a GitHub (pasos de arriba). `streamlit_app.py` y `requirements.txt` deben quedar en la **raíz** del repositorio, no dentro de una subcarpeta.
2. Entra a [share.streamlit.io](https://share.streamlit.io) e inicia sesión con tu cuenta de GitHub.
3. Pulsa **Create app** (o **New app**) y elige **Deploy a public app from GitHub**.
4. Selecciona tu repositorio, la rama `main` y en **Main file path** escribe `streamlit_app.py`.
5. Opcional: define una URL personalizada en **App URL**.
6. Pulsa **Deploy**. Tras uno o dos minutos la app estará en `https://TU-APP.streamlit.app`.

Notas:

- Para ejecutarla en tu computador: `pip install -r requirements.txt` y luego `streamlit run streamlit_app.py`.
- Si el contenido se corta al final de la página, sube el control **Alto del visor** de la barra lateral (flecha `>` arriba a la izquierda).
- Los datos de cada persona se guardan en su navegador. Si Streamlit duerme la app por inactividad, los datos siguen en cada navegador, pero conviene exportar el CSV como respaldo.
- Los mapas, gráficos y librerías se cargan por CDN, así que la app necesita internet en el navegador.

## Formato del CSV

Columnas (la primera fila es el encabezado):

| Columna | Descripción |
|---|---|
| `codigo` | Código del punto (M-01…). Si no existe, se crea con `lat` y `lng`. |
| `lat`, `lng` | Coordenadas decimales (solo necesarias para puntos nuevos). |
| `tipo` | Vivienda, Comercio o Institución. |
| `estrato` | Alto, Medio, Bajo o Comercial. |
| `habitantes` | Habitantes o generadores del punto. |
| `dia` | Entero de 0 a 7. |
| `organico`, `papel_carton`, `plasticos`, `vidrio`, `metales`, `sanitarios`, `no_aprovechables`, `peligrosos` | Pesos en kg. |
| `volumen_litros` | Volumen del recipiente en litros (opcional). |

Se acepta coma o punto decimal. Una fila con el mismo `codigo` y `dia` reemplaza al registro existente. Hay un ejemplo en `examples/muestra_campo.csv`.

## Fórmulas

Notación: `P` = peso total diario de un punto (kg), `N` = habitantes o generadores del punto, `Pk` = peso de la categoría k, `V` = volumen (m³). Las sumas se hacen solo sobre muestras válidas (sin Día 0 si la casilla está activa).

**Generación per cápita (GPC) de una muestra**

```
GPC_j = P_j / N_j            [kg/hab·día]
```

**GPC promedio ponderada** (suma de pesos entre suma de habitantes-día)

```
GPC = Σ P_j / Σ N_j
```

**Desviación estándar muestral** de las GPC individuales

```
s = sqrt( Σ (GPC_j − GPC_media)² / (n − 1) )
```

**Composición física**

```
% categoría k = Pk / Σ P × 100
```

**Potencial de gestión:** orgánicos compostables (materia orgánica), reciclables inorgánicos (papel y cartón, plásticos, vidrio, metales), disposición final (sanitarios y rechazo) y peligrosos.

**% aprovechable total** = % orgánicos + % reciclables inorgánicos.

**Aprovechamiento efectivo estimado**

```
Σ (Pk × a_k) / Σ P × 100        a_k = fracción aprovechable de la categoría k
```

**Densidad suelta**

```
ρ = Σ P / Σ V               [kg/m³]   (volúmenes medidos, 1 m³ = 1000 L)
```

Si ningún registro trae volumen, se estima con las densidades referenciales de `waste_factors.json`:

```
ρ = P / Σ ( Pk / ρ_k )
```

**Emisiones evitadas**

```
CO2e = Σ ( Pk × a_k × FE_k )     [kg CO2e]
```

`FE_k` es el factor de emisión evitada por kg valorizado.

## Supuestos y limitaciones

- El Día 0 se trata como día de estabilización y se descarta por defecto.
- Las densidades, los porcentajes de aprovechamiento y los factores de emisión de `data/waste_factors.json` son **referenciales**. Reemplázalos por datos locales antes de usar los resultados en un informe oficial.
- Las emisiones evitadas son una estimación indicativa, no un inventario de GEI certificado.
- Los residuos peligrosos y los de disposición final no se consideran valorizables.
- Esta herramienta apoya el cálculo, pero el diseño muestral (número de viviendas, estratificación, tamaño de muestra) debe seguir la guía vigente de tu autoridad ambiental.

## Referencias técnicas

- MINAM (Perú). *Guía para la caracterización de residuos sólidos municipales* (aprobada por R.M. N.º 457-2018-MINAM). Verifica la versión vigente en [gob.pe/minam](https://www.gob.pe/minam).
- OPS/CEPIS. Sakurai, K. (2005). *Procedimientos estadísticos para los estudios de caracterización de residuos sólidos*. Lima: CEPIS/OPS.
- OPS/CEPIS. Sakurai, K. (1982). *Método sencillo del análisis de residuos sólidos*. Lima: CEPIS/OPS.
- IPCC (2006). *Guidelines for National Greenhouse Gas Inventories*, Volume 5: Waste.
- US EPA. *Waste Reduction Model (WARM)*, factores de emisión por material y tratamiento.

## Librerías (CDN)

Leaflet 1.9.4, Chart.js 4.4.1, PapaParse 5.4.1, jsPDF 2.5.1 y jspdf-autotable 3.5.31, cargadas desde cdnjs. Teselas del mapa © colaboradores de OpenStreetMap.
