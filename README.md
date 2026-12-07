# Rumbo

App personal instalable (PWA) para organizar el día: tareas, agenda, proyectos, bandeja, finanzas, compras, mascotas, salud, deporte, notas, hábitos, vencimientos y avisos push.

- **Micrófono** (botón rojo): mantén presionado y habla; al soltar se escribe lo que dijiste (Whisper en Cloudflare) y el asistente lo reparte en tus áreas, creando categorías nuevas si hace falta. Revisas y confirmas.
- **Avisos push** que llegan con la app cerrada, a la hora que programes (hora de Ecuador).
- Datos en Firebase (Firestore + Auth): cada cuenta solo ve lo suyo.

## Cómo está hecha

Página estática (sin compilación) publicada con GitHub Pages.

| Archivo | Para qué |
|---|---|
| `index.html` | Toda la app (diseño y lógica) |
| `config.js` | Configuración pública del proyecto de Firebase y clave VAPID |
| `sw.js` | Service worker: instala la app, la actualiza sola y recibe los push. **Sube `VERSION` en cada cambio.** |
| `manifest.webmanifest`, `icons/` | Ícono y nombre al instalar en el teléfono |
| `firestore.rules` | Reglas de seguridad (cada usuario solo lee y escribe `users/{su uid}`) |
| `vendor/` | SDK de Firebase 10.12.2 (compat) |
| `.github/workflows/avisos.yml`, `.github/vigilante/avisos.mjs` | Vigilante que manda los avisos (secreto `FIREBASE_SERVICE_ACCOUNT`) |
| `cloudflare/reloj-avisos.js` | Worker con cron cada minuto que dispara el vigilante (secreto `GH_TOKEN`) |

El dictado y el asistente usan el mismo Worker de Bodegas (`asistente-carniceros`, Workers AI gratis).

## Instalar en el teléfono

- **iPhone (Safari):** abrir el enlace → Compartir → *Añadir a pantalla de inicio*. Los avisos push en iPhone solo funcionan desde la app instalada.
- **Android (Chrome):** abrir el enlace → menú ⋮ → *Instalar app*.

## Qué entiende el asistente
Agregar tareas, avisos, gastos, ingresos, compras, ideas, notas, proyectos, mascotas, cuidados, medicamentos, hábitos y apartados nuevos; y también borrar, marcar como hecho o cambiar lo que ya existe ("borra los pendientes", "ya compré la leche", "pasa la reunión al jueves").
