# 🎨 Studio13 Sesiones fotograficas

## Descripción
Studio13 es un sitio web desarrollado para una empresa de fotografía, diseñado para presentar de manera profesional sus servicios, trabajos y diferentes tipos de sesiones fotográficas.

El sitio cuenta con una interfaz moderna y elegante, enfocada en destacar el contenido visual de la empresa y facilitar la navegación de los usuarios. Incluye secciones como **Inicio, Servicios, Portafolio, Paquetes,Nosotros y Contacto(Reserva)**, además de categorías fotografícas como **Corporativas,Quinceañero,Fotos Familiares,Embarazo,Parejas,Snacks Queik,Eventos,Exteriores**.

El proyecto busca fortalecer la presencia digital de Studio13 y ofrecer a sus clientes una experiencia visual clara, atractiva y profesional.

---
## Características Principales
* Visualización de portafolio y trabajos fotográficos.
* Exploración de galerías y categorías fotografícas.
* Presentación de servicios y paquetes fotográficos.
* Interfaz moderna, elegante y adaptable a diferentes dispositivos.
* Navegación intuitiva entre las diferentes secciones del sitio.
* Sección de contacto para facilitar la comunicación con los clientes.
* Organización del contenido fotográfico por categorías como Corporativas,Quinceañero,Fotos Familiares,Embarazo,Parejas,Snacks Queik,Eventos,Exteriores.
* Identidad visual basada en la paleta de colores de Studio13.
---

## Tecnologías Utilizadas

### Frontend

- React
- Vite
- JavaScript
- CSS
- Tailwind CSS

### Panel Administrativo

- React
- Vite
- JavaScript
- CSS
- Tailwind CSS

### Backend

- Node.js
- Express.js
- Prisma ORM
- PostgreSQL

### Herramientas de Desarrollo

- Git
- GitHub
- Visual Studio Code
- Postman

---

## Arquitectura del Proyecto

```text
STUDIO13/
src/
│
├── frontend/
│   ├── public/
│   ├── src/
│   ├── package.json
│   ├── vite.config.js
│   └── ...
│
├── admin/
│   ├── public/
│   ├── src/
│   ├── package.json
│   ├── vite.config.js
│   └── ...
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── prisma/
│   ├── routes/
│   ├── .env
│   ├── .gitignore
│   ├── index.js
│   ├── swagger.js
│   ├── package.json
│   └── package-lock.json
│
├── .gitignore
├── CONTRIBUTING.md
└── README.md
```

---

## Requisitos Previos

Antes de ejecutar el proyecto, asegúrese de tener instalado:

- Node.js (versión 20 o superior)
- PostgreSQL
- Git
- npm

---

## Instalación

### 1. Clonar el repositorio

```bash
git clone https://github.com/Evylian06/STUDIO13.git
```

### 2. Instalar dependencias

Frontend:

```bash
cd frontend
npm install
```

Panel Administrativo:

```bash
cd admin
npm install
```

Backend:

```bash
cd backend
npm install
```

---

## Configuración de Variables de Entorno

Crear un archivo `.env` dentro de la carpeta `backend`.

Ejemplo:

```env
DATABASE_URL="postgresql://usuario:contraseña@localhost:5432/colorimetria_amazonica"
PORT=4000
```

---

## Configuración de la Base de Datos

Ejecutar las migraciones:

```bash
npx prisma migrate dev
```

Generar el cliente Prisma:

```bash
npx prisma generate
```

---

## Ejecución del Proyecto

### Backend

```bash
npm run dev
```

### Frontend

```bash
npm run dev
```

### Panel Administrativo

```bash
npm run dev
```

---

## Uso como aplicación en iOS

El panel administrativo y el sitio público incluyen manifest, iconos y metadatos para instalarse en iPhone o iPad y abrirse en modo aplicación (sin la barra de Safari).

### Probar desde la red local

1. Inicia el backend, el frontend y el panel administrativo en la computadora.
2. Conecta el iPhone a la misma red Wi-Fi.
3. Averigua la IP local de la computadora (por ejemplo `192.168.1.20`).
4. Abre en Safari `http://192.168.1.20:3002` para el panel o `http://192.168.1.20:3000` para el sitio.
5. Toca **Compartir → Añadir a pantalla de inicio**.

Los servidores de Vite ya aceptan conexiones de la red local (`server.host`). El backend permite orígenes de red privada durante el desarrollo, y las apps calculan la URL de la API usando el mismo host desde el que se abren.

### Producción

- Publica ambas apps con **HTTPS**; iOS solo habilita el service worker y algunas funciones de aplicación en conexión segura.
- Configura el servidor para devolver `index.html` en todas las rutas del panel y del sitio (fallback de SPA), de modo que rutas como `/Inicio` o `/contacto` funcionen al abrir la app instalada.
- Define `VITE_API_URL` en el build si la API vive en otro dominio.
- Agrega el dominio público del frontend y del panel a `CORS_ORIGINS` en `src/backend/.env`.
- La sesión del panel se guarda en `sessionStorage`, por lo que al cerrar la app instalada se solicita iniciar sesión nuevamente.

## Notificaciones push del panel

El panel administrativo puede avisar a la dueña cuando se guarda una solicitud pública (queda `PENDIENTE`) o una reserva creada desde el panel (queda `CONFIRMADA`). Los avisos llegan por Web Push aunque la app esté cerrada o la pantalla esté bloqueada, siempre que el sistema operativo y la conexión lo permitan.

### Configuración del backend

1. Genera un par de claves VAPID desde `src/backend`:

   ```bash
   npm run push:vapid
   ```

2. Añade las claves a `src/backend/.env` (nunca las incluyas en el repositorio):

   ```env
   VAPID_PUBLIC_KEY="clave-publica"
   VAPID_PRIVATE_KEY="clave-privada"
   VAPID_SUBJECT="mailto:administracion@tudominio.com"
   ```

3. Aplica la migración de Prisma sin borrar datos:

   ```bash
   npx prisma migrate deploy
   ```

4. Publica el panel con **HTTPS** y define `VITE_API_URL` con la URL HTTPS del backend si vive en otro dominio. Agrega el dominio del panel a `CORS_ORIGINS`.

El endpoint del backend debe poder salir por HTTPS hacia los servicios push del navegador (por ejemplo `*.push.apple.com` para Safari/iOS y los servicios de Google/Mozilla en Android/escritorio).

### Activar en iPhone o iPad

Web Push en iOS y iPadOS requiere **iOS/iPadOS 16.4 o posterior** y solo funciona en apps añadidas a la pantalla de inicio (no en una pestaña normal de Safari).

1. Abre el panel en Safari.
2. Toca **Compartir → Añadir a pantalla de inicio**.
3. Abre **Studio13 Admin** desde el icono nuevo.
4. Inicia sesión y entra a **Configuración → Notificaciones push**.
5. Pulsa **Activar notificaciones** y concede el permiso.
6. Usa **Enviar notificación de prueba** y comprueba el aviso. Después cierra la app, bloquea la pantalla y crea una solicitud real desde el sitio público para validar la entrega.

Si el permiso fue rechazado, actívalo en **Ajustes → Notificaciones → Studio13 Admin** del iPhone. Si la app no aparece allí, elimínala de la pantalla de inicio y vuelve a añadirla.

### Activar en Android

Abre el panel con HTTPS en Chrome, inicia sesión, entra a **Configuración → Notificaciones push** y pulsa **Activar notificaciones**. También puedes instalar el panel desde el menú de Chrome. La entrega real depende de la conexión, el ahorro de batería y los ajustes de notificaciones del dispositivo.

---

# Funcionalidades Implementadas

### Visitantes

* Visualización del portafolio fotográfico.
* Exploración de galerías y categorías de fotografía.
* Consulta de servicios y paquetes disponibles.
* Navegación intuitiva entre las diferentes secciones.
* Diseño adaptable para dispositivos móviles y de escritorio.
* Acceso a información de contacto de Studio13.

### Administradores

* Gestión del contenido fotográfico.
* Administración de galerías y categorías.
* Registro y actualización de información de servicios.
* Administración del contenido mostrado a los visitantes.
* Gestión de la información mediante un panel administrativo.

---
## Base de Datos

El proyecto utiliza PostgreSQL como sistema de gestión de bases de datos y Prisma ORM para facilitar la comunicación entre el backend y la base de datos.

---




## Autor

**Daniel Rivera Berrospi**

Proyecto desarrollado como parte de la formación académica y práctica en desarrollo web full stack.

---

## Estado del Proyecto

✅ Versión funcional en desarrollo final.

