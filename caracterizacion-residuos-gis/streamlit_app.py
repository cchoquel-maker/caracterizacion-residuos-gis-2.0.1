"""Despliegue en Streamlit Community Cloud (share.streamlit.io).

La herramienta es 100 % frontend (index.html + css + js). Este archivo la incrusta
en Streamlit: lee los archivos del repositorio, los une en un solo HTML y lo muestra
con components.html. Sin cambios, el mismo repositorio también funciona en GitHub Pages.
"""
import json
from pathlib import Path

import streamlit as st
import streamlit.components.v1 as components

ROOT = Path(__file__).parent

st.set_page_config(
    page_title="ECRS · Caracterización de Residuos Sólidos",
    page_icon="♻️",
    layout="wide",
    initial_sidebar_state="collapsed",
)

st.markdown(
    """
    <style>
      .block-container {padding: 0.5rem 0.5rem 0 0.5rem; max-width: 100%;}
      header[data-testid="stHeader"] {background: transparent;}
    </style>
    """,
    unsafe_allow_html=True,
)


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


@st.cache_data(show_spinner=False)
def build_html() -> str:
    """Devuelve index.html con CSS, JS y factores incrustados (el iframe no resuelve rutas relativas)."""
    html = read("index.html")

    css_tag = '<link rel="stylesheet" href="css/styles.css">'
    if css_tag not in html:
        raise RuntimeError("No se encontró la etiqueta de styles.css en index.html")
    html = html.replace(css_tag, "<style>\n" + read("css/styles.css") + "\n</style>")

    factors = json.loads(read("data/waste_factors.json"))
    factors_script = "<script>window.__WASTE_FACTORS__ = " + json.dumps(factors, ensure_ascii=False) + ";</script>\n"

    for name in ("calculator", "exporters", "app"):
        tag = f'<script src="js/{name}.js"></script>'
        if tag not in html:
            raise RuntimeError(f"No se encontró la etiqueta de js/{name}.js en index.html")
        prefix = factors_script if name == "calculator" else ""
        html = html.replace(tag, prefix + "<script>\n" + read(f"js/{name}.js") + "\n</script>")
    return html


with st.sidebar:
    st.header("Opciones")
    height = st.slider("Alto del visor (px)", 1800, 6000, 3000, 100)
    st.download_button(
        "Descargar plantilla CSV",
        data=read("examples/muestra_campo.csv"),
        file_name="muestra_campo.csv",
        mime="text/csv",
    )
    st.caption(
        "Los datos se guardan en el navegador de cada persona. "
        "Exporta el CSV o el PDF para conservar tu trabajo."
    )

components.html(build_html(), height=height, scrolling=True)
