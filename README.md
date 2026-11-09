# Petfile

Track your pet's daily routines and health, backed by Supabase.

## Primeros pasos

```bash
git clone <repo-url>
cd petfile
nvm use                  # la versión de `.nvmrc`
pnpm install
cp .env.example .env
```

La versión de Node está fijada en [`.nvmrc`](.nvmrc). No es una preferencia: por debajo de la 22 la suite de e2e muere entera antes de abrir el navegador, y el parche concreto que hay ahí es el que cierra el aviso de seguridad del 21 de octubre de 2026.

Rellena `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_KEY` en `.env` con los valores de tu proyecto de Supabase. Si no tienes un proyecto todavía, sigue [`docs/supabase-setup.md`](docs/supabase-setup.md), que cubre la creación del proyecto, las credenciales de Google OAuth y la cuenta de test de e2e.

Después:

```bash
pnpm web                 # target web, http://localhost:8081
pnpm android             # dev build nativo (Android) — la plataforma de destino
pnpm ios                 # dev build nativo (iOS)
```

El sign-in con Google necesita un dev build nativo (`pnpm android` / `pnpm ios`), no Expo Go — el flujo de OAuth usa un redirect de esquema personalizado que Expo Go no soporta. Ver el porqué en [`docs/supabase-setup.md`](docs/supabase-setup.md).

### Usarla en el móvil sin el Mac

`pnpm android` y `pnpm android:usb` dejan la app dependiendo del servidor de desarrollo. Para **usarla durante el día**, lo que hace falta es un APK de release, que lleva el bundle de JS dentro:

```bash
pnpm android:apk        # ~44 MB en android/app/build/outputs/apk/release/app-release.apk
pnpm android:install    # o copia el fichero al móvil y ábrelo
```

Ni Metro, ni WiFi, ni cable una vez instalado. Tres cosas que conviene saber:

- **Va firmado con el keystore de debug** (el que trae la plantilla de Expo). Sirve para uso privado, pero `npx expo prebuild --clean` regenera esa clave y entonces Android se niega a instalar sobre la app existente: hay que desinstalar primero.
- **Los `EXPO_PUBLIC_*` se inlinean al compilar**, así que el APK lleva lo que hubiera en `.env` en ese momento. Si cambias de proyecto de Supabase, recompila.
- **Necesita JDK 17** (AGP falla con JDK 24+). El script fija `JAVA_HOME` él mismo con `/usr/libexec/java_home -v 17`.
- **Tras subir la versión hay que sincronizar el proyecto nativo**: `npx expo prebuild -p android` (sin `--clean`, para no regenerar el keystore). `android/app/build.gradle` guarda el `versionName` del último prebuild, así que sin ese paso el APK sigue diciendo la versión vieja. El prebuild borra `android/local.properties`, por eso los scripts fijan `ANDROID_HOME` ellos mismos.
- **Antes del MVP la versión es `0.x`**, para que llegar a 1.0.0 signifique algo. El `versionCode` sale de `major*10000 + minor*100 + patch`, monótono desde 0.2.0 (200) hasta 1.0.0 (10000) — salvo al **bajar** la versión a propósito, donde Android rechaza la instalación: `adb install -r -d` **tampoco** lo salva: Android 15 solo honra `-d` en un APK debuggable. La única vía es `adb uninstall com.petfile.app` antes, que borra la sesión de Supabase (un login con Google para recuperarla) y los ajustes locales — la mascota, la foto y el registro están en el servidor y sobreviven.
- **La build lleva también el commit**: el pie dice `v1.2.0 · 6bae961`, con `+` si el árbol tenía cambios sin commitear. La versión solo distingue dos builds si alguien se acuerda de subirla; el hash las distingue gratis. Ojo: **Metro cachea el app config**, así que un cambio de versión no llega a un servidor ya arrancado — `expo start --clear`.
- **Sube la versión antes de compilar.** La versión vive en `package.json` y `app.config.js` la lleva a la build (y deriva `android.versionCode` de ella), así que hay un solo número que tocar. Se muestra al pie del login y de Ajustes: dos instalaciones distintas diciendo `1.0.0` costaron una tarde persiguiendo un bug ya arreglado.

`pnpm android` lanza la app apuntando al servidor por la **IP de la LAN**, así que el móvil tiene que alcanzar el Mac por WiFi: si cae a datos móviles, entra en otra red o el firewall bloquea el puerto 8081, la app se queda en el splash **sin ningún error**. `pnpm android:usb` evita esa dependencia por completo — sirve en `127.0.0.1` a través de `adb reverse`, sobre el cable, y abre el dev build (nunca Expo Go). No recompila, así que es también la forma rápida de volver a entrar tras un cambio solo de JS.

## Secretos

- `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_KEY` **no son secretos**: cualquier variable `EXPO_PUBLIC_*` se incrusta en el bundle del cliente y es extraíble por cualquiera con la app instalada. Los datos están protegidos por las políticas de RLS en `supabase/migrations/`, no por ocultar esta clave.
- La clave `service_role` de Supabase y el client secret de Google OAuth **nunca** entran en este repositorio. El client secret de Google se pega directamente en el dashboard de Supabase (Authentication → Providers → Google), donde Supabase hace el intercambio de tokens del lado del servidor.
- El hook `.githooks/pre-commit` bloquea el commit de `.env` (o cualquier `.env*` salvo `.env.example`) y de contenido con forma de secreto (claves `service_role`, JWTs, `sb_secret_...`, `GOCSPX-...`). `pnpm install` lo conecta automáticamente vía el script `prepare`.

## Desarrollo y testing

Esta app **no tiene bypass de autenticación en modo desarrollo**. Todos los entornos, incluido el desarrollo local, requieren un sign-in real con Google.

Los tests end-to-end de Playwright usan cuentas de Supabase dedicadas, identificadas solo por email: `loki@e2e.com` y `thor@e2e.com`, más `odin@e2e.com` y `freya@e2e.com` como invitadas para las pruebas de reparto (las contraseñas nunca se documentan aquí — viven únicamente en `.env`, ver `E2E_EMAIL` / `E2E_PASSWORD` en `.env.example`).

```bash
pnpm test          # Jest — lógica de dominio pura (validación, mapeo de RPC, fechas, razas)
pnpm test:e2e       # Playwright — flujo completo (login, onboarding)
pnpm test:e2e:ui    # Playwright con UI mode, para depurar visualmente con el trace viewer
```

**Una cuenta por worker.** La suite borra entre tests todas las mascotas de la cuenta con la que está firmada, y `onboarding.spec.ts` necesita además que su cuenta no tenga ninguna. Las dos cosas pasan en el servidor, así que aislar contextos de navegador no las toca: cada worker firma con su propia cuenta, y el número de workers no puede pasar del número de cuentas que haya en `.env`.

**Por defecto, el menor de tres techos: las cuentas, la máquina y lo que está medido** — una cuenta por worker, un worker por cada dos procesadores lógicos, y como mucho dos. Cuatro workers bajan la suite de 7,3 a unos 4,5 minutos, pero perdieron dos de seis pasadas en pruebas distintas, así que se piden a mano (`E2E_WORKERS=4`) y no los trae nadie de regalo. Dos workers miden 9 minutos donde uno mide 16,5, así que el ahorro no es opcional; pero un runner de CI con cuatro hilos se queda en dos y uno de dos hilos corre en serie, sin que nadie tenga que acordarse de configurarlo. La suite dice en una línea qué número salió y de qué dos techos. Un checkout con una sola cuenta corre en serie y lo dice igual, en vez de fallar al arrancar por un número que nadie eligió. Pedir explícitamente más workers que cuentas (`E2E_WORKERS=4 pnpm test:e2e`) sí **se niega a arrancar**: ahí el número está elegido, y dos workers sobre la misma cuenta son justo la carrera que esto elimina — aparecería como tests fallando por elementos que faltan en sitios sin relación.

## Scripts

| Script                 | Descripción                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `pnpm start`           | Arranca el servidor de Expo. Pulsa `a` para abrir en un dev build de Android ya instalado |
| `pnpm android`         | Compila, instala y lanza el dev build nativo de Android (`expo run:android`)              |
| `pnpm android:usb`     | Vuelve a lanzar el dev build ya instalado **por cable**, sin recompilar                   |
| `pnpm android:apk`     | Compila un **APK de release autónomo** (arm64), sin Metro ni cable después de instalarlo  |
| `pnpm android:install` | Instala ese APK por `adb`                                                                 |
| `pnpm ios`             | Compila, instala y lanza el dev build nativo de iOS (`expo run:ios`)                      |
| `pnpm web`             | Arranca el servidor de desarrollo apuntando a web                                         |
| `pnpm lint`            | `eslint .` — config plana sobre `eslint-config-expo` más las invariantes del proyecto     |
| `pnpm lint:fix`        | `eslint . --fix`                                                                          |
| `pnpm format`          | `prettier --write .` — el hook de pre-commit ya lo hace sobre lo que se stagea            |
| `pnpm format:check`    | `prettier --check .`                                                                      |
| `pnpm typecheck`       | `tsc --noEmit` — comprobación de tipos de todo el proyecto                                |
| `pnpm test`            | Ejecuta la suite de Jest                                                                  |
| `pnpm test:e2e`        | Ejecuta la suite end-to-end de Playwright                                                 |
| `pnpm test:e2e:ui`     | Ejecuta Playwright en UI mode (trace viewer)                                              |

> **Qué añade el lint sobre la config de Expo.** Tres invariantes del proyecto pasan de ser greps en AGENTS.md a ser errores: `Text` no se importa de `react-native` fuera del wrapper que aplica la tipografía, `@supabase/supabase-js` no se importa desde `app/` ni `components/`, y no hay `any`. Y dos reglas suben de warning a error porque cazan defectos que parecen bugs de datos: `react-hooks/exhaustive-deps` y las del React Compiler (`react-hooks/refs`, `react-hooks/set-state-in-effect`). **ESLint está fijado a 9**: `eslint-plugin-react` no es compatible con 10 y falla antes de analizar un solo fichero.

## Stack tecnológico

| Capa            | Tecnología                               | Versión                  |
| --------------- | ---------------------------------------- | ------------------------ |
| Framework       | Expo                                     | ~57.0.21                 |
| Routing         | Expo Router                              | ~57.0.20                 |
| UI              | React Native                             | 0.86.3                   |
| UI              | React                                    | 19.2.3                   |
| Lenguaje        | TypeScript                               | ~6.0.3                   |
| Estilos         | NativeWind                               | 5.0.0-preview.4          |
| Estilos         | Tailwind CSS                             | 4.3.3                    |
| Estilos         | `react-native-css`                       | 3.0.7                    |
| Iconos          | `lucide-react-native`                    | ^1.41.0                  |
| Iconos          | `react-native-svg`                       | 15.15.4                  |
| Fechas          | `react-native-ui-datepicker`             | ^3.3.0                   |
| Imágenes        | `expo-image-picker`                      | ~57.0.16                 |
| Imágenes        | `expo-image-manipulator`                 | ~57.0.16                 |
| Insets          | `react-native-safe-area-context`         | ~5.7.0                   |
| Backend         | `@supabase/supabase-js`                  | ^2.112.4                 |
| Formato         | Prettier + `prettier-plugin-tailwindcss` | 3.9.6 / 0.8.1            |
| Linting         | ESLint + `eslint-config-expo`            | 9.39.5 / 57.0.2          |
| Tests unitarios | Jest (`jest-expo`)                       | ~29.7.0 (preset ~57.0.5) |
| Tests e2e       | Playwright                               | ^1.62.1                  |

## Arquitectura

```
app/                     → Expo Router: rutas por archivo (solo rutas, sin UI compartida)
  (auth)/                → login
  (tabs)/                → shell autenticado (home, health, profile)
components/ui/            → primitivos del sistema de diseño que componen las pantallas
  Screen.tsx              → contenedor de página; uno de los dos sitios que consumen los insets
  Sheet.tsx               → hoja inferior: velo, panel, y el inset de teclado que un Modal necesita
  MonthCalendar.tsx       → un mes de días, cada uno diciendo qué pasó en él
  calendar.ts             → el tema Nordic Ice que comparten los dos selectores de fecha
  Version.tsx             → la versión del build, al pie del login y de Ajustes
  keyboard.ts             → cuánto de la pantalla tapa el teclado del sistema
  Fab.tsx                 → la acción flotante y el menú que abre
  Slider.tsx              → un valor dentro de un rango, propio en lugar de nativo
  Chip.tsx                → chip selector + ChipGroup (fila de selección única)
  Group.tsx               → sección de formulario con contorno hairline
  NavRow.tsx              → una fila callada que lleva a algún sitio: etiqueta a la izquierda, chevron a la derecha
  Toast.tsx               → mensaje transitorio; ToastProvider lo monta sobre el navegador
  ErrorNote.tsx           → un fallo dicho donde pasó: marca roja, frase neutra
  Celebration.tsx         → confeti de un disparo; CelebrationProvider lo monta sobre el navegador
  Checkbox.tsx            → flag booleano voluntario, sin marcar por defecto
  DateField.tsx           → fecha + picker propio (mes+año si es aproximada)
  TimePicker.tsx          → la esfera de reloj detrás del glifo de un campo de hora
  BreedField.tsx          → combobox de raza: sugiere de una lista, acepta texto libre
  TextField.tsx           → input con etiqueta asociada, y la unidad dentro del campo
  FieldLabel.tsx          → la etiqueta de campo en mayúsculas
  Text.tsx                → texto en la tipografía de la app; el único Text que importa la app
  Avatar.tsx              → foto de la mascota, o su inicial cuando no hay foto
  AvatarEditor.tsx        → encuadre de esa foto sobre el círculo en el que se verá
  PetSwitcher.tsx         → las caras de la casa en una franja; la hoja es el camino del desbordamiento
  Button.tsx              → botón: primario / outlined / secundario / link, con tono danger
  LoadingScreen.tsx       → estado de carga a pantalla completa
  tokens.ts               → valores Nordic Ice para props de RN que className no alcanza
lib/                      → lógica de dominio y acceso a datos
  supabase.ts             → único punto de import de @supabase/supabase-js en el código de app
  auth.tsx                → contexto de sesión / OAuth de Google
  settings.tsx            → formatos de hora y duración, guardados en el dispositivo
  walk.ts                 → el paseo que sigue en marcha, que es un hecho sobre la app y no sobre el perro
  pending.ts              → una parada que el teléfono aún no pudo contarle al servidor, y cómo la reintenta
  pet.tsx                 → a qué mascota atiende este teléfono, y la fila que resuelve y publica
  pets.ts                 → validación, creación, edición y borrado de la mascota
  photos.ts               → foto de la mascota: elegir, subir y firmar la URL de lectura
  events.ts               → el registro del día: paseos, comidas, medicación e incidencias, en una sola tabla
  weights.ts              → la línea de peso: una fecha y no un instante, y un valor por día
  treatments.ts           → vacunas, desparasitación y antiparasitarios, y cuándo toca la siguiente
  vets.ts                 → las dos clínicas, y cómo llegar a ellas
  stools.ts               → cómo fueron las heces de un paseo, en una escala cuyo valor sano es el del medio
  failures.ts             → tope de espera de cada petición y su mensaje en la voz de la app
  toasts.ts               → qué hace que dos avisos sean el mismo, y qué hace una repetición
  dates.ts                → conversión entre el ISO del wire y el DD/MM/AAAA de la UI
  clock.ts                → dónde cae una hora en una esfera, y la vuelta
  age.ts                  → la edad a partir de la fecha de nacimiento y su etapa de vida
  framing.ts              → las cuentas del recorte del avatar
  duration.ts             → minutos a "1h 30m" y vuelta
  breeds.ts               → lista de razas y el reconocimiento de "mestizo"
  limit.ts                → cuánto puede ocupar una nota, y qué significa eso para una que ya es más larga
  markdown.ts             → las formas de bloque de una nota: encabezado, viñetas, números, párrafo
  goalbar.ts              → cuál de tres cosas hace la barra de objetivo al cerrar un paseo
  strip.ts                → cuántas caras caben al lado del engranaje antes de tener que apilarse
supabase/migrations/      → esquema Postgres, RLS, funciones RPC
e2e/                       → specs de Playwright + helpers de sign-in
```

**Invariante clave:** las pantallas nunca importan `@supabase/supabase-js` directamente — dentro del código de la app, solo `lib/supabase.ts` lo hace. Cualquier acceso a datos pasa por `lib/`. (`e2e/auth.ts` también usa `createClient` directamente, pero es código de test: crea su propio cliente para sembrar la sesión y limpiar datos, fuera del runtime de la app.)

**Invariantes del sistema de diseño:** la UI compartida vive en `components/ui/`, nunca en `app/`, que es solo para rutas. Los insets de ventana se consumen **únicamente en `Screen` y `Sheet`**, los dos contenedores de página — ninguna pantalla llama a `useSafeAreaInsets()` por su cuenta. `Screen` mantiene la acción principal fuera de la barra de navegación de Android; `Sheet` mantiene el panel por encima del teclado, que es algo que un `Modal` no puede heredar de `Screen` porque vive fuera del árbol que `Screen` acolcha — y bajo edge-to-edge Android no redimensiona la ventana, así que sin eso el teclado tapaba la hoja del paseo entera. Y cualquier color que necesite una prop de React Native sale de `components/ui/tokens.ts`, nunca de un hex reescrito a mano; `global.css` sigue siendo la fuente de verdad para todo lo que alcance un `className`.

**El registro del día y los datos de salud** viven en tres tablas que añade `0006_events_weights_treatments.sql`, y su forma sigue una sola regla: **lo que la app calcula lleva columnas; lo que solo enseña, no.** Paseos, comidas, medicación e incidencias comparten `pet_events` porque son el mismo tipo de hecho —algo pasó a una hora— y se leen como una lista; sus detalles van en `details`. Los pesos (`pet_weights`) y los tratamientos (`pet_treatments`) tienen tabla propia porque de ellos salen una línea y una fecha de próxima dosis, y un cálculo que lee de un `jsonb` es un cálculo frágil. La única clave promovida es la duración del paseo, porque el objetivo diario se mide contra su suma. **El objetivo diario va de 30 a 300 minutos, o no hay objetivo**: el suelo no es un capricho —con dos niveles, un objetivo de 15 minutos pondría el segundo en 30 y la celebración sería cosa de todos los días—, y no hay excepción para un valor guardado antes de la regla: el perfil lo marca como cualquier otro error.

**La app encuadra la foto, no el sistema.** El picker se abre sin recorte (`allowsEditing: false`) para que llegue la imagen entera, `components/ui/AvatarEditor.tsx` la encuadra sobre el círculo en el que se verá, `lib/framing.ts` convierte la geometría del escenario en un rectángulo de recorte y `expo-image-manipulator` lo aplica. **`expo-image-manipulator` es módulo nativo:** después de traer este cambio hay que recompilar la dev build (`pnpm android`), no basta con recargar.

**La foto vive en Storage, no en la base.** `0005_pet_photos_bucket.sql` crea un bucket **privado** `pet-photos`, y `pets.photo_url` guarda la **ruta del objeto**, no una URL: la app firma una URL de una hora cuando va a mostrarla. Un bucket público sería el único sitio donde tener el enlace vencería a las políticas de RLS, y el nombre de la columna viene del esquema inicial — hoy miente a medias, y tanto la migración como `lib/photos.ts` lo dicen. Las políticas de storage resuelven la propiedad a través de `pet_owners`, la misma tabla que las de `pets`, así que compartir una mascota comparte también su foto. **Lo que no hizo fue salir gratis**, y aquí ponía que sí: esas cuatro políticas escriben su propia comprobación de pertenencia en vez de llamar a `is_pet_owner`, así que el reparto por roles tuvo que reescribirlas una a una en `0009_role_aware_policies.sql`. Sin esas cuatro sentencias, un familiar podría haber borrado la foto del perro. **Y borrar la ficha se llevaba por delante su foto, o la abandonaba, según el orden**: desde `0009` quitar la foto y borrar la ficha dejaron de ser el mismo permiso, así que la pantalla borra primero la fila; pero `pet_owners` cae con ella en cascada y las políticas de storage resuelven por ahí, de modo que después ya no quedaba nadie capaz de sacar el objeto del bucket. `0011_orphaned_photos.sql` lo cierra con la misma rama en dos políticas, la de lectura y la de borrado —un objeto cuyo primer segmento de ruta no es el id de ninguna mascota se puede encontrar y retirar— y con la función `security definer` que responde esa pregunta fuera de RLS, que es la parte que no se puede escribir en línea sin regalar la foto de un perro vivo. **Hacen falta las dos**: la Storage API tiene que encontrar el objeto antes de poder borrarlo, así que solo con la de borrado la retirada vuelve vacía y sin error. **Y esa función no está publicada**: `0012_private_orphan_check.sql` la mueve a un esquema `private` que PostgREST no sirve, porque en `public` y concedida a `authenticated` cualquiera con sesión podía preguntarle por un id y leer el `false` como «esa ficha existe». La política la sigue llamando desde dentro —una expresión de política se evalúa como quien consulta, así que el `execute` tiene que seguir ahí— y la API ya no la ve.

**Y quién puede recoger esa foto suelta lo decide `0013_photo_collectors.sql`.** Tal como lo dejó `0011`, podía **cualquier cuenta con sesión**: medido el 05-11-2026 contra la Storage API real, un extraño sin relación alguna con la ficha lista la raíz del bucket, recibe el id de la mascota borrada como nombre de carpeta, y se baja la foto. La cabecera de `0011` lo acotaba diciendo que hacía falta conocer el id, y eso es cierto para descargar y falso para listar. La `0013` cambia la pregunta: en vez de «¿existe esta ficha?» —un hecho sobre los datos de otro, que es justo lo que no se deja acotar— pregunta «¿estaba yo en esta casa cuando se borró?». Un disparador `before delete` sobre `pets` copia las pertenencias a `public.pet_photo_collectors` justo antes de que caigan en cascada, y las dos políticas consultan eso. **El `before` no es un detalle**: un `after` encontraría `pet_owners` ya vacía y no escribiría nada, en silencio. Una foto abandonada **anterior** a esa migración no tiene reclamación y no puede tenerla, así que solo la alcanza `service_role` — por eso `docs/supabase-setup.md` manda barrer antes de aplicarla.

El modelo de datos en Postgres no tiene concepto de "household": `pets` pertenece a uno o más usuarios a través de `pet_owners`, que desde `0007_sharing_roles.sql` ya no es una tabla de unión pelada —lleva nivel y caducidad, y el bloque siguiente cuenta lo que eso cambia—. La creación de una mascota es atómica vía una función RPC `security definer` (`create_pet_with_owner`) que escribe `pets` y `pet_owners` en la misma transacción.

**Compartir la ficha ya no es futuro, y nunca fue un `insert`.** Aquí ponía que repartir una mascota entre varias personas «en el futuro» sería un `insert` en `pet_owners` y no un rediseño del esquema: lo segundo se cumplió —la tabla de unión aguantó— y lo primero era falso en los dos extremos de la frase. Cuatro migraciones (`0007`–`0010`) lo construyen en el servidor:

- **`pet_owners` lleva un nivel y un fin.** Cuatro roles (`owner`, `tutor`, `sitter`, `relative`) y un `expires_at`. Quien abrió la ficha **no puede** tener fecha de fin, y eso es una restricción de la tabla y no una costumbre: un `owner` caducado se leería como familiar y dejaría la casa sin nadie capaz de repartir. `pet_role(pet_id)` devuelve el nivel **efectivo**, con la caducidad ya descontada — un cuidador vencido baja a familiar, y un familiar vencido deja de tener acceso.
- **Ninguna escritura sobre `pet_owners` pasa por una política.** `authenticated` no tiene `insert`, `update` ni `delete` sobre esa tabla: se escribe desde funciones `security definer` y desde ningún otro sitio. Las dos únicas que reparten o retiran acceso son `grant_pet_access` y `revoke_pet_access`, con sus guardas, y solo quien abrió la ficha puede llamarlas; la tercera puerta es `create_pet_with_owner`, que escribe la fila del que abre la ficha en la misma transacción que la mascota y no concede nada a nadie más. El porqué cabe en una línea: una política de `update` sobre esa tabla dejaría a un cuidador subirse el rol a sí mismo.
- **Diecinueve políticas preguntan qué nivel, no si eres miembro.** `0009` reescribe las quince de las cuatro tablas de `public` que cuelgan de una mascota —`pets`, `pet_events`, `pet_weights` y `pet_treatments`— y las cuatro de `storage.objects`. (La quinta tabla, `pet_owners`, tiene una sola política de lectura, y quien la amplía es `0008`.) La matriz completa está en la cabecera de esa migración, y su origen en la §1 de [`docs/specs/2026-10-26-compartir-la-ficha-design.md`](docs/specs/2026-10-26-compartir-la-ficha-design.md).
- **Quién apuntó cada entrada deja de poder declararse.** `0010` añade tres disparadores `before insert or update`: el autor se observa al insertar y se conserva al editar. Es lo que hace que «un cuidador corrige lo suyo, y solo lo suyo» sea una regla y no una esperanza.

**Todavía no hay pantalla.** Ni `app/`, ni `components/`, ni `lib/` leen `role` ni `expires_at`; las invitaciones, el canje y la lista de accesos son de la fase siguiente. Lo que está montado es el servidor, y quien lo prueba es `e2e/sharing-policies.spec.ts` con las cuentas invitadas. Un apunte para quien siga: **`lib/database.types.ts` se regenera, no se parchea a mano** —lee el esquema vivo— y va por detrás de estas cuatro migraciones hasta que alguien con la CLI de Supabase lo vuelva a generar.

## Compilación de producción

- **Nativo (iOS/Android):** se compila con [EAS Build](https://docs.expo.dev/build/introduction/) (`eas build`). **Todavía no configurado en este repo** — no existe `eas.json`; la primera build real requiere `eas init` para generarlo.
- **Web:** `expo export --platform web` genera un bundle estático desplegable en cualquier hosting estático (Vercel, Netlify, GitHub Pages, etc.).

## CI/CD

**No hay CI/CD configurado todavía.** No existe ningún workflow (por ejemplo en `.github/workflows/`) que ejecute lint, tests o builds automáticamente. Es un hueco conocido, no una omisión silenciosa.

## Documentación

- Setup de Supabase y Google OAuth: [`docs/supabase-setup.md`](docs/supabase-setup.md)
- Sistema de diseño: [`DESIGN.md`](DESIGN.md) — tokens, componentes y las reglas con nombre
- Contexto de producto: [`PRODUCT.md`](PRODUCT.md) — a quién sirve, qué está decidido y qué no
