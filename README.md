# Sistema de Reprogramación de Clases basado en Disponibilidad Horaria

Aplicación web que centraliza la disponibilidad horaria de alumnos y docentes, sugiere horarios de reprogramación según el nivel de coincidencia y gestiona la aprobación de la solicitud ante la coordinación académica.

**Universidad Tecnológica del Perú (UTP) · Ingeniería de Sistemas e Informática · Curso: Desarrollo Web Integrado · Ciclo 07 · Arequipa, 2026**

## Demo

- Frontend: [https://tu-app.vercel.app]
- API: [https://tu-backend.up.railway.app/api]

## Problema que resuelve

Cuando una clase no puede dictarse en su horario original (feriado, actividad institucional o imprevisto del docente), hoy se reprograma de forma manual e informal, preguntando por WhatsApp o Aula Virtual. Esto genera reprogramaciones que excluyen a estudiantes con cruce de horario y obliga a la coordinación a aprobar sin información completa.

El sistema calcula, a partir de los bloques de no disponibilidad de cada persona, las franjas con mayor porcentaje de alumnos libres y gestiona el flujo de solicitud y aprobación.

## Funcionalidades

| Rol | Qué puede hacer |
|---|---|
| **Alumno** | Registrar su disponibilidad semanal y recibir la fecha definitiva de las clases reprogramadas |
| **Docente** | Registrar su disponibilidad, ver opciones sugeridas ordenadas por porcentaje, proponer una fecha manual, enviar la solicitud y consultar su historial |
| **Coordinación académica** | Aprobar o rechazar solicitudes, consultar el historial y administrar usuarios, cursos y matrículas |

Todos los roles reciben notificaciones dentro del sistema.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Frontend | Angular 22 (componentes standalone, signals, formularios reactivos) |
| Backend | Spring Boot, Java [versión], API REST |
| Seguridad | Spring Security, JWT, contraseñas cifradas con BCrypt |
| Persistencia | Spring Data JPA / Hibernate |
| Base de datos | MySQL |
| Pruebas | JUnit 5, Spring Boot Test (MockMvc) |
| Despliegue | Vercel (frontend), Railway (backend y base de datos) |

## Arquitectura

```
Navegador (Angular) ──HTTPS + JSON + JWT──► Spring Boot (API REST) ──JPA──► MySQL
```

El backend sigue una arquitectura por capas: **controller** (endpoints REST), **service** (lógica de negocio, incluido el cálculo de disponibilidad), **repository** (acceso a datos) y **model/dto** (entidades y objetos de intercambio). En el frontend, los servicios HTTP de `core/services` consumen la API y un interceptor agrega el token JWT a cada petición.

## Estructura del repositorio

```
.
├── src/main/java/reprogramacion_api/   # Backend
│   ├── config/                         # Seguridad, CORS, datos de prueba
│   ├── security/                       # JWT y filtro de autenticación
│   ├── model/                          # Entidades JPA
│   ├── repository/
│   ├── service/                        # Lógica de negocio y algoritmo de disponibilidad
│   ├── controller/                     # Endpoints REST
│   ├── dto/
│   └── exception/
├── src/test/                           # Pruebas del backend
├── pom.xml
└── frontend/                           # Frontend Angular
    └── src/app/
        ├── core/                       # Servicios HTTP, interceptores, guards, modelos
        ├── features/                   # Pantallas por rol
        ├── layout/                     # Estructura principal y menú
        └── shared/                     # Componentes reutilizables
```

## Cómo ejecutarlo en local

### Requisitos

- JDK [versión] y Maven (o el wrapper `mvnw` incluido)
- Node.js [versión] con npm
- MySQL en ejecución

### 1. Backend

Configura `src/main/resources/application.properties` con tus datos locales:

```properties
spring.datasource.url=jdbc:mysql://localhost:3306/reprogramacion_db?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=America/Lima
spring.datasource.username=root
spring.datasource.password=TU_PASSWORD
spring.jpa.hibernate.ddl-auto=update

app.jwt.secret=UNA_CLAVE_LARGA_DE_AL_MENOS_32_CARACTERES
app.jwt.expiration-ms=86400000
```

Luego ejecuta:

```bash
./mvnw spring-boot:run        # Windows: mvnw.cmd spring-boot:run
```

La API queda en `http://localhost:8080`. En el primer arranque se crean las tablas y se cargan datos de prueba.

### 2. Frontend

```bash
cd frontend
npm install
npm start
```

La aplicación queda en `http://localhost:4200`. La dirección de la API se define en `frontend/src/environments/`.

## Usuarios de prueba

Se crean automáticamente con la clave `123456` (solo para desarrollo y demostración):

| Rol | Correo |
|---|---|
| Coordinación | coordinacion@utp.edu.pe |
| Docente | docente@utp.edu.pe |
| Alumno | alumno1@utp.edu.pe, alumno2@utp.edu.pe |

## Endpoints principales

| Rol | Método y ruta | Descripción |
|---|---|---|
| Público | `POST /api/auth/login` | Inicio de sesión, devuelve el token JWT |
| Todos | `GET /api/notificaciones` | Notificaciones propias |
| Alumno y docente | `GET/POST/PUT/DELETE /api/disponibilidad` | Bloques de no disponibilidad propios |
| Docente | `GET /api/clases/mias` | Clases del docente |
| Docente | `GET /api/clases/{id}/opciones` | Opciones sugeridas por porcentaje de coincidencia |
| Docente | `GET /api/propuestas/evaluar` | Vista previa de una fecha manual |
| Docente | `POST /api/propuestas` | Guardar una propuesta |
| Docente | `POST /api/solicitudes` | Enviar la solicitud a coordinación |
| Docente y coordinación | `GET /api/solicitudes` | Historial (el docente ve solo las suyas) |
| Coordinación | `PUT /api/solicitudes/{id}/resolver` | Aprobar o rechazar |
| Coordinación | `/api/usuarios`, `/api/cursos` | Mantenimiento de usuarios, cursos y matrículas |

Todas las rutas, salvo el login, requieren el header `Authorization: Bearer <token>`.

## Cómo funciona el cálculo de opciones

1. Se generan franjas candidatas de lunes a sábado, de 07:00 a 22:00, con la duración de la clase original.
2. Se descartan las franjas en las que el docente tiene un bloque de no disponibilidad.
3. Para cada franja restante se calcula el porcentaje: alumnos libres ÷ alumnos matriculados.
4. Se ordenan por porcentaje descendente y, en empate, por fecha y hora más tempranas.

El cálculo está aislado en `CalculadorDisponibilidad` y cuenta con pruebas unitarias, incluida una de rendimiento (menos de 3 segundos para 40 alumnos).

## Pruebas

```bash
./mvnw test
```

Las pruebas de integración usan la base de datos configurada, por lo que MySQL debe estar en ejecución.

## Despliegue

| Componente | Plataforma |
|---|---|
| Frontend Angular | Vercel (directorio raíz `frontend`, `npm run build`) |
| Backend Spring Boot | Railway |
| Base de datos MySQL | Railway |

En producción, la clave JWT y las credenciales de la base de datos se definen como variables de entorno. Se debe autorizar el dominio del frontend en la configuración CORS del backend, y el servidor debe escuchar en el puerto que asigna la plataforma (`server.port=${PORT:8080}`).

## Alcance y limitaciones

- No hay integración con el sistema académico real de la UTP: los horarios de cursos se simulan con datos de prueba.
- No se gestiona la disponibilidad de aulas ni laboratorios, solo la de personas.
- No se cruza con el cronograma de evaluaciones.
- La aprobación de la coordinación es una decisión humana registrada en el sistema.
- Las notificaciones son internas, no se envían por correo.

## Equipo

| Integrante | CUI | Rol en el proyecto |
|---|---|---|
| Pedro David Jorge Huaynalaya Montes | U23321591 | Líder de proyecto / Backend |
| Reiner Isai Paiva Ticona | U22236354 | Frontend / Documentación |
| Luciana Graciela Canales Palomino | U23304661 | Base de datos / QA y Testing |

**Docente:** MBA Mg. Ing. Carlos Atencio Torres
