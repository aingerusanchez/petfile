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

Ni Metro, ni WiFi, ni cable una vez instalado. Lo que conviene saber:

- **Va firmado con el keystore de debug**, que es un fichero fijo que trae la plantilla de Expo y no una clave generada por proyecto. Sirve para uso privado, y por eso **reinstalar encima de la app existente funciona sin más**. Aquí ponía lo contrario —que `npx expo prebuild --clean` regenera la clave y obliga a desinstalar— y costaba una desinstalación que nadie necesitaba, con la sesión y los ajustes locales por delante. Medido el 28-10-2026: cualquier prebuild recrea `android/app/debug.keystore`, con `--clean` o sin él, el fichero que queda es idéntico byte a byte, y `adb install -r` respondió `Success` sobre la instalación anterior conservando la sesión de Google. La única instalación que falla de verdad es la de una versión **más baja**, y está más abajo, en la viñeta de la versión `0.x`.
- **Los `EXPO_PUBLIC_*` se inlinean al compilar**, así que el APK lleva lo que hubiera en `.env` en ese momento. Si cambias de proyecto de Supabase, recompila.
- **Necesita JDK 17** (AGP falla con JDK 24+). El script fija `JAVA_HOME` él mismo con `/usr/libexec/java_home -v 17`.
- **Tras subir la versión hay que sincronizar el proyecto nativo**: `npx expo prebuild -p android`. `android/app/build.gradle` guarda el `versionName` del último prebuild, así que sin ese paso el APK sigue diciendo la versión vieja. El prebuild borra `android/local.properties`, por eso los scripts fijan `ANDROID_HOME` ellos mismos.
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
pnpm test          # Jest — la lógica pura de `lib/`, las invariantes de estilo de `components/` y el reparto de workers de e2e
pnpm test:e2e       # Playwright — cada pantalla sobre el build web, contra Supabase real: login, alta, diario, salud, perfil, ajustes y las políticas de reparto
pnpm test:e2e:ui    # Playwright con UI mode, para depurar visualmente con el trace viewer
```

**Una cuenta por worker.** La suite borra entre tests todas las mascotas de la cuenta con la que está firmada, y `onboarding.spec.ts` necesita además que su cuenta no tenga ninguna. Las dos cosas pasan en el servidor, así que aislar contextos de navegador no las toca: cada worker firma con su propia cuenta, y el número de workers no puede pasar del número de cuentas que haya en `.env`.

**Por defecto, el menor de tres techos**, y la suite dice en una línea qué número salió y de dónde: una cuenta por worker, un worker por cada dos procesadores lógicos, y como mucho dos (`ESTABLISHED_WORKERS` en `e2e/accounts.ts`). Con las dos cuentas de worker que admite la lista y un Mac de doce hilos eso da dos workers; un checkout con una sola cuenta, o un runner de dos hilos, corre en serie en vez de fallar al arrancar por un número que nadie eligió. **Ese «dos» ya no está tan asentado como su nombre dice**: el 16-12-2026 dos workers fallaron dos veces seguidas, en pruebas distintas cada vez y que pasan todas aisladas, y la misma suite pasó limpia en serie (`E2E_WORKERS=1`). Eso apunta a contención y no al código, y no prueba que un solo worker no falle nunca — es lo primero que repetir cuando un fallo no se reproduce aislado. Pedir explícitamente más workers que cuentas (`E2E_WORKERS=4 pnpm test:e2e`) sí **se niega a arrancar**: ahí el número está elegido, y dos workers sobre la misma cuenta son justo la carrera que esto elimina. Los tiempos y cada fallo medido, incluidos los cuatro workers que se probaron y se descartaron, están en [`e2e/AGENTS.md`](e2e/AGENTS.md).

## Scripts

| Script                 | Descripción                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `pnpm start`           | Regenera el changelog y arranca el servidor de Expo. Pulsa `a` para abrir en un dev build de Android ya instalado    |
| `pnpm android`         | Regenera el changelog; compila, instala y lanza el dev build nativo de Android (`expo run:android`)                  |
| `pnpm android:usb`     | Vuelve a lanzar el dev build ya instalado **por cable**, sin recompilar                                              |
| `pnpm android:apk`     | Regenera el changelog y compila un **APK de release autónomo** (arm64), sin Metro ni cable después de instalarlo     |
| `pnpm android:install` | Instala ese APK por `adb`                                                                                            |
| `pnpm ios`             | Compila, instala y lanza el dev build nativo de iOS (`expo run:ios`)                                                 |
| `pnpm web`             | Regenera el changelog y arranca el servidor de desarrollo apuntando a web                                            |
| `pnpm lint`            | `eslint .` — config plana sobre `eslint-config-expo` más las invariantes del proyecto                                |
| `pnpm lint:fix`        | `eslint . --fix`                                                                                                     |
| `pnpm format`          | `prettier --write .` — el hook de pre-commit ya lo hace sobre lo que se stagea                                       |
| `pnpm format:check`    | `prettier --check .`                                                                                                 |
| `pnpm typecheck`       | `tsc --noEmit` — comprobación de tipos de todo el proyecto                                                           |
| `pnpm test`            | Ejecuta la suite de Jest                                                                                             |
| `pnpm test:e2e`        | Ejecuta la suite end-to-end de Playwright                                                                            |
| `pnpm test:e2e:ui`     | Ejecuta Playwright en UI mode (trace viewer)                                                                         |
| `pnpm changelog`       | Vuelca `CHANGELOG.md` en `lib/changelog.generated.ts`, que es lo que lee la app; un test falla si los dos se separan |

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
| Formato         | Prettier + `prettier-plugin-tailwindcss` | ^3.9.6 / ^0.8.1          |
| Linting         | ESLint + `eslint-config-expo`            | ^9.39.5 / ^57.0.2        |
| Tests unitarios | Jest (`jest-expo`)                       | ~29.7.0 (preset ~57.0.5) |
| Tests e2e       | Playwright                               | ^1.62.1                  |

## Arquitectura

```
app/                     → Expo Router: rutas por archivo (solo rutas, sin UI compartida)
  _layout.tsx            → layout raíz: tipografía, insets, sesión y los anfitriones que viven sobre el navegador
  index.tsx              → la entrada: comprueba si la cuenta tiene mascota y redirige
  (auth)/                → login
  auth/callback.tsx      → el destino del redirect de OAuth, `petfile://auth/callback`
  onboarding.tsx         → alta de una mascota: la primera, u otra más desde el perfil
  (tabs)/                → shell autenticado (home, health, profile)
  settings.tsx           → Ajustes: cómo quiere leer la app este tutor; ruta de stack, no una cuarta pestaña
  treatments.tsx         → todo lo que se le ha dado al perro, y una forma de recorrerlo
  search.tsx             → buscar en el diario por lo que se escribió, se marcó o por quién paseó, para llegar a su día
  weights.tsx            → todas las pesadas que ha habido, con sitio para leerlas
  +not-found.tsx         → pantalla propia de ruta no encontrada
  _sitemap.tsx           → el `/_sitemap` de Expo Router, abierto en desarrollo y cerrado en producción
components/AGENTS.md      → notas para agentes: lo que el navegador esconde y el dispositivo no
components/ui/            → primitivos del sistema de diseño que componen las pantallas
  AGENTS.md               → notas para agentes: las cuatro trampas de `react-native-ui-datepicker`
  index.ts                → el barril: lo que las pantallas importan de `components/ui`
  Screen.tsx              → contenedor de página; uno de los tres sitios que consumen los insets
  Sheet.tsx               → hoja inferior: velo, panel, y el inset de teclado que un Modal necesita
  ScreenHeader.tsx        → la vuelta atrás y el nombre de dónde estás, en una pantalla a la que no llegan las pestañas
  MonthCalendar.tsx       → un mes de días, cada uno diciendo qué pasó en él
  calendar.ts             → el tema Nordic Ice que comparten los dos selectores de fecha
  calendarArrows.tsx      → sus flechas, para que no tomen el color del teléfono
  Version.tsx             → la versión del build, al pie del login y de Ajustes
  keyboard.ts             → cuánto de la pantalla tapa el teclado del sistema
  Fab.tsx                 → la acción flotante y el menú que abre
  Slider.tsx              → un valor dentro de un rango, propio en lugar de nativo
  Chip.tsx                → chip selector + ChipGroup (fila de selección única)
  Segmented.tsx           → uno de dos o tres, en una sola pista unida; el elegido se invierte
  Group.tsx               → sección de formulario con contorno hairline
  NavRow.tsx              → una fila callada que lleva a algún sitio: etiqueta a la izquierda, chevron a la derecha
  Toast.tsx               → mensaje transitorio; ToastProvider lo monta sobre el navegador
  ToastProvider.tsx       → monta la pila de avisos por encima de todo lo demás
  ErrorNote.tsx           → un fallo dicho donde pasó: marca roja, frase neutra
  Celebration.tsx         → confeti de un disparo; CelebrationProvider lo monta sobre el navegador
  CelebrationProvider.tsx → monta la celebración sobre el navegador
  Skeleton.tsx            → un bloque en el sitio del contenido que aún no ha llegado, con su misma forma
  Checkbox.tsx            → flag booleano voluntario, sin marcar por defecto
  DateField.tsx           → fecha + picker propio (mes+año si es aproximada)
  TimePicker.tsx          → la esfera de reloj detrás del glifo de un campo de hora
  BreedField.tsx          → combobox de raza: sugiere de una lista, acepta texto libre
  SuggestField.tsx        → un campo de texto que sugiere y acepta cualquier cosa; de él sale el de raza
  TextField.tsx           → input con etiqueta asociada, y la unidad dentro del campo
  FieldLabel.tsx          → la etiqueta de campo en mayúsculas
  Markdown.tsx            → el Markdown justo para un texto que escribe una casa, y nada más
  MarkdownHelp.tsx        → lo que entiende el campo de nota, para quien se lo pregunte
  Changelog.tsx           → lo que cambió el build que está corriendo
  Text.tsx                → texto en la tipografía de la app; el único Text que importa la app
  Avatar.tsx              → foto de la mascota, o su inicial cuando no hay foto
  AvatarEditor.tsx        → encuadre de esa foto sobre el círculo en el que se verá
  AvatarFlight.tsx        → un retrato que viaja de donde se tocó a donde aterriza
  AvatarFlightProvider.tsx → monta ese retrato viajero sobre el navegador
  PetSwitcher.tsx         → las caras de la casa en una franja; la hoja es el camino del desbordamiento
  GoalBlock.tsx           → el bloque del objetivo diario: la barra, y el control del paseo, que sigue ahí aunque no haya objetivo
  StoolField.tsx          → lo que dejó el perro en el paseo, en una escala de cinco puntos
  StoolMark.tsx           → las cinco consistencias, dibujadas
  TreatmentSheet.tsx      → el formulario en el que se escribe y se corrige un tratamiento
  IllnessSheet.tsx        → una enfermedad y su pauta: se abre para leerla, y desde ahí se corrige o se borra
  MedicineForm.tsx        → una medicación de la pauta, dentro de esa misma hoja: escribirla, corregirla y terminarla
  IconAction.tsx          → la acción de una fila, solo con su icono y su nombre dicho en voz alta
  ConfirmDialog.tsx       → la pregunta antes de terminar, borrar o quitar; en rojo solo si no se puede deshacer
  DoseEntry.tsx           → una toma en el registro del día: el círculo que la marca y la fila que abre su hoja
  DoseSheet.tsx           → a qué hora se ha dado, y una nota
  treatmentIcons.ts       → un glifo por tipo de tratamiento, que enseña y no decora
  VetCard.tsx             → las dos clínicas en una tarjeta, con un selector entre ellas
  WeightLine.tsx          → el peso como forma, espaciado por fecha y no por índice
  WeightSheet.tsx         → apuntar o corregir una pesada
  MealPlanSection.tsx     → la dieta en el perfil: leerla, definirla y quitarla
  MealEntry.tsx           → una toma en el registro del día: el círculo que la confirma y la fila que abre su hoja
  MealSheet.tsx           → cuánto ha comido y una nota; «no ha comido» siempre dice por qué
  SearchRow.tsx           → un resultado del buscador: el día, qué fue y dónde coincide
  Highlighted.tsx         → un texto con las coincidencias marcadas
  GoogleMark.tsx          → la «G» oficial de Google, en sus cuatro colores
  Button.tsx              → botón: primario / outlined / secundario / link, con tonos danger y warning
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
  meals.ts                → la dieta y las tomas del día: qué tocaba, qué se contestó y qué dice cada fila
  dayMeals.ts             → las tomas del día para el diario: dos lecturas, y el toque que marca antes de que conteste el servidor
  search.ts               → la búsqueda, pura: qué coincide, por qué y en qué orden
  diaryRead.ts            → todo lo que el buscador lee de una ficha, a la vez y entero o nada
  searchCache.ts          → esa lectura, guardada hasta que se cierra la app o se escribe algo
  frequentSearches.ts     → las búsquedas que más usa cada cuenta, en el dispositivo
  paging.ts               → leer por páginas lo que la API cortaría en 1.000 filas
  text.ts                 → comparar sin tildes ni mayúsculas, y dónde coincide
  weights.ts              → la línea de peso: una fecha y no un instante, y un valor por día
  trend.ts                → qué dice un historial de pesadas sobre sí mismo: una regla, dos presentaciones
  treatments.ts           → vacunas, desparasitación y antiparasitarios, y cuándo toca la siguiente
  illnesses.ts            → lo que el veterinario dijo que tiene, y desde qué día: validación, lectura y escritura
  dayIllnesses.ts         → las enfermedades para el diario: las del día en pantalla y las que marca el calendario
  doses.ts                → la pauta y sus tomas: qué toca cada día, qué se ha dado y a qué hora
  dayDoses.ts             → las tomas del día para el diario: dos lecturas, y el toque en camino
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
  celebrated.ts           → los hitos que este dispositivo ya ha celebrado
  strip.ts                → cuántas caras caben al lado del engranaje antes de tener que apilarse
  changelog.generated.ts  → `CHANGELOG.md` hecho módulo por `scripts/changelog.mjs`; no se edita
  database.types.ts       → los tipos del esquema, generados por `supabase gen types`; se regenera, no se parchea
supabase/migrations/      → esquema Postgres, RLS, funciones RPC
supabase/AGENTS.md        → notas para agentes: el modelo de reparto, las políticas de Storage y la historia de `0007`–`0022`
e2e/                       → specs de Playwright + helpers de sign-in
e2e/AGENTS.md              → notas para agentes: cómo se escriben los specs, por qué hay los workers que hay y cada fallo intermitente medido
```

**Invariante clave:** las pantallas nunca importan `@supabase/supabase-js` directamente — dentro del código de la app, solo `lib/supabase.ts` lo hace. Cualquier acceso a datos pasa por `lib/`. (`e2e/auth.ts` también usa `createClient` directamente, pero es código de test: crea su propio cliente para sembrar la sesión y limpiar datos, fuera del runtime de la app.)

**Invariantes del sistema de diseño:** la UI compartida vive en `components/ui/`, nunca en `app/`, que es solo para rutas. Los insets de ventana se consumen **en `Screen` y `Sheet`**, los dos contenedores de página, **y en `ToastProvider`**, que vive por encima del navegador y tiene que separar los avisos del borde y de la barra de pestañas por su cuenta — ninguna pantalla llama a `useSafeAreaInsets()`, y en `app/` no hay una sola llamada. `Screen` mantiene la acción principal fuera de la barra de navegación de Android; `Sheet` mantiene el panel por encima del teclado, que es algo que un `Modal` no puede heredar de `Screen` porque vive fuera del árbol que `Screen` acolcha — y bajo edge-to-edge Android no redimensiona la ventana, así que sin eso el teclado tapaba la hoja del paseo entera. Y cualquier color que necesite una prop de React Native sale de `components/ui/tokens.ts`, nunca de un hex reescrito a mano; `global.css` sigue siendo la fuente de verdad para todo lo que alcance un `className`.

**El registro del día y los datos de salud** viven en tres tablas que añade `0006_events_weights_treatments.sql`, y su forma sigue una sola regla: **lo que la app calcula lleva columnas; lo que solo enseña, no.** Paseos, comidas, medicación e incidencias comparten `pet_events` porque son el mismo tipo de hecho —algo pasó a una hora— y se leen como una lista; sus detalles van en `details`. Los pesos (`pet_weights`) y los tratamientos (`pet_treatments`) tienen tabla propia porque de ellos salen una línea y una fecha de próxima dosis, y un cálculo que lee de un `jsonb` es un cálculo frágil. La única clave promovida es la duración del paseo, porque el objetivo diario se mide contra su suma. **El objetivo diario va de 30 a 300 minutos, o no hay objetivo**: el suelo no es un capricho —con dos niveles, un objetivo de 15 minutos pondría el segundo en 30 y la celebración sería cosa de todos los días—, y no hay excepción para un valor guardado antes de la regla: el perfil lo marca como cualquier otro error.

**La app encuadra la foto, no el sistema.** El picker se abre sin recorte (`allowsEditing: false`) para que llegue la imagen entera, `components/ui/AvatarEditor.tsx` la encuadra sobre el círculo en el que se verá, `lib/framing.ts` convierte la geometría del escenario en un rectángulo de recorte y `expo-image-manipulator` lo aplica. **`expo-image-manipulator` es módulo nativo:** después de traer este cambio hay que recompilar la dev build (`pnpm android`), no basta con recargar.

**La foto vive en Storage, no en la base.** `0005_pet_photos_bucket.sql` crea un bucket **privado** `pet-photos`, y `pets.photo_url` guarda la **ruta del objeto**, no una URL: la app firma una URL de una hora cuando va a mostrarla. Un bucket público sería el único sitio donde tener el enlace vencería a las políticas de RLS, y el nombre de la columna viene del esquema inicial — hoy miente a medias, y tanto la migración como `lib/photos.ts` lo dicen. Las políticas de storage resuelven la propiedad a través de `pet_owners`, la misma tabla que las de `pets`, así que compartir una mascota comparte también su foto. **Lo que no hizo fue salir gratis**, y aquí ponía que sí: esas cuatro políticas escriben su propia comprobación de pertenencia en vez de llamar a `is_pet_owner`, así que el reparto por roles tuvo que reescribirlas una a una en `0009_role_aware_policies.sql`. Sin esas cuatro sentencias, un familiar podría haber borrado la foto del perro. **Y borrar la ficha se llevaba por delante su foto, o la abandonaba, según el orden**: desde `0009` quitar la foto y borrar la ficha dejaron de ser el mismo permiso, así que la pantalla borra primero la fila; pero `pet_owners` cae con ella en cascada y las políticas de storage resuelven por ahí, de modo que después ya no quedaba nadie capaz de sacar el objeto del bucket. `0011_orphaned_photos.sql` lo cierra con la misma rama en dos políticas, la de lectura y la de borrado —un objeto cuyo primer segmento de ruta no es el id de ninguna mascota se puede encontrar y retirar— y con la función `security definer` que responde esa pregunta fuera de RLS, que es la parte que no se puede escribir en línea sin regalar la foto de un perro vivo. **Hacen falta las dos**: la Storage API tiene que encontrar el objeto antes de poder borrarlo, así que solo con la de borrado la retirada vuelve vacía y sin error. **Y esa función no está publicada**: `0012_private_orphan_check.sql` la mueve a un esquema `private` que PostgREST no sirve, porque en `public` y concedida a `authenticated` cualquiera con sesión podía preguntarle por un id y leer el `false` como «esa ficha existe». La política la sigue llamando desde dentro —una expresión de política se evalúa como quien consulta, así que el `execute` tiene que seguir ahí— y la API ya no la ve.

**Y quién puede recoger esa foto suelta lo decide `0013_photo_collectors.sql`.** Tal como lo dejó `0011`, podía **cualquier cuenta con sesión**: medido el 05-11-2026 contra la Storage API real, un extraño sin relación alguna con la ficha lista la raíz del bucket, recibe el id de la mascota borrada como nombre de carpeta, y se baja la foto. La cabecera de `0011` lo acotaba diciendo que hacía falta conocer el id, y eso es cierto para descargar y falso para listar. La `0013` cambia la pregunta: en vez de «¿existe esta ficha?» —un hecho sobre los datos de otro, que es justo lo que no se deja acotar— pregunta «¿estaba yo en esta casa cuando se borró?». Un disparador `before delete` sobre `pets` copia las pertenencias a `public.pet_photo_collectors` justo antes de que caigan en cascada, y las dos políticas consultan eso. **El `before` no es un detalle**: un `after` encontraría `pet_owners` ya vacía y no escribiría nada, en silencio. Una foto abandonada **anterior** a esa migración no tiene reclamación y no puede tenerla, así que solo la alcanza `service_role` — por eso `docs/supabase-setup.md` manda barrer antes de aplicarla.

El modelo de datos en Postgres no tiene concepto de "household": `pets` pertenece a uno o más usuarios a través de `pet_owners`, que desde `0007_sharing_roles.sql` ya no es una tabla de unión pelada —lleva nivel y caducidad, y el bloque siguiente cuenta lo que eso cambia—. La creación de una mascota es atómica vía una función RPC `security definer` (`create_pet_with_owner`) que escribe `pets` y `pet_owners` en la misma transacción.

**Compartir la ficha ya no es futuro, y nunca fue un `insert`.** Aquí ponía que repartir una mascota entre varias personas «en el futuro» sería un `insert` en `pet_owners` y no un rediseño del esquema: lo segundo se cumplió —la tabla de unión aguantó— y lo primero era falso en los dos extremos de la frase. Cuatro migraciones (`0007`–`0010`) lo construyen en el servidor:

- **`pet_owners` lleva un nivel y un fin.** Cuatro roles (`owner`, `tutor`, `sitter`, `relative`) y un `expires_at`. Quien abrió la ficha **no puede** tener fecha de fin, y eso es una restricción de la tabla y no una costumbre: un `owner` caducado se leería como familiar y dejaría la casa sin nadie capaz de repartir. `pet_role(pet_id)` devuelve el nivel **efectivo**, con la caducidad ya descontada — un cuidador vencido baja a familiar, y un familiar vencido deja de tener acceso.
- **Ninguna escritura sobre `pet_owners` pasa por una política.** `authenticated` no tiene `insert`, `update` ni `delete` sobre esa tabla: se escribe desde funciones `security definer` y desde ningún otro sitio. Las dos únicas que reparten o retiran acceso son `grant_pet_access` y `revoke_pet_access`, con sus guardas, y solo quien abrió la ficha puede llamarlas; la tercera puerta es `create_pet_with_owner`, que escribe la fila del que abre la ficha en la misma transacción que la mascota y no concede nada a nadie más. El porqué cabe en una línea: una política de `update` sobre esa tabla dejaría a un cuidador subirse el rol a sí mismo.
- **Diecinueve políticas preguntan qué nivel, no si eres miembro.** `0009` reescribe las quince de las cuatro tablas de `public` que cuelgan de una mascota —`pets`, `pet_events`, `pet_weights` y `pet_treatments`— y las cuatro de `storage.objects`. (La quinta tabla, `pet_owners`, tiene una sola política de lectura, y quien la amplía es `0008`.) La matriz completa está en la cabecera de esa migración, y su origen en la §1 de [`docs/specs/2026-10-26-compartir-la-ficha-design.md`](docs/specs/2026-10-26-compartir-la-ficha-design.md).
- **Quién apuntó cada entrada deja de poder declararse.** `0010` añade tres disparadores `before insert or update`: el autor se observa al insertar y se conserva al editar. Es lo que hace que «un cuidador corrige lo suyo, y solo lo suyo» sea una regla y no una esperanza. La única excepción es de `0020_closed_account_authors.sql`: al cerrarse una cuenta, sus entradas se quedan y pierden la firma. La clave ajena lo pedía desde `0006` y el propio disparador lo deshacía. El diario (`pet_events`) queda fuera de esa excepción desde `0022`, para que un paseo siga diciendo quién lo dio.

**Todavía no hay pantalla de compartir.** La app ya lee el nivel de acceso con `pet_role` —el diario para saber si puede cerrar el paseo de otro, el buscador y Salud para esconder lo que un nivel no ve o no puede escribir—, pero nada en `app/`, `components/` ni `lib/` lee `expires_at`: la caducidad la descuenta `pet_role`. Las invitaciones, el canje y la lista de accesos son de la fase siguiente. Lo que está montado es el servidor, y quien lo prueba es `e2e/sharing-policies.spec.ts` con las cuentas invitadas.

**Lo único del reparto que ya se ve es quién da cada paseo** (v0.34.0). `0015_walk_author_names.sql` añade `walk_author_names(pet_id)`, una función `security definer` que devuelve el **nombre de pila** de cada autor de un paseo de esa ficha, y solo a quien tiene acceso a ella; a cualquier otro le devuelve cero filas, lo mismo que una ficha sin paseos, así que no sirve para saber si una ficha existe. Lee `profiles` —legible solo por su dueño— y, si ahí no hay nombre, el que Google dejó en `auth.users`, sin ampliar ninguna política. El diario titula el paseo «De paseo con Mikel» o «Paseo con Mikel» (`lib/authors.ts`). **El nombre sobrevive a la cuenta** (v0.46.0, `0022_past_walkers.sql`): justo antes de borrarse una, su nombre de pila se copia a `private.past_walkers`, una fila por perro que paseó, y la función mira ahí en último lugar. Para olvidar a alguien se borra su fila desde el SQL Editor; todavía no hay botón.

**Las comidas por tomas tienen sus propias tablas** (v0.37.0, `0016_meal_plans.sql`). `pet_meal_plans` guarda la dieta —qué come y cuántos gramos al día— con el día en que empieza, `pet_meal_plan_slots` sus tomas con una hora aproximada, y `pet_meal_marks` lo que se contestó de cada toma de cada día. **La dieta tiene historia y la marca copia lo que tocaba**: cambiar la dieta no reescribe los días ya vividos, porque cada día lee la dieta vigente en su fecha y cada marca guarda el nombre de la toma y la ración del momento en que se hizo. Una dieta solo se guarda con fecha de hoy: `save_meal_plan` rechaza cualquier otra y, desde `0017_meal_plan_start_window.sql` (v0.38.1), también las políticas de las dos tablas, para quien escriba sin pasar por la función y guardarla dos veces el mismo día la corrige en vez de apilarla. **Dos móviles que marcan la misma toma dejan una sola fila**: `unique (pet_id, day, slot)` rechaza la segunda, y la app lo lee como «ya estaba» y vuelve a leer, no como un error. La matriz de permisos es la del diario: un cuidador marca y corrige lo suyo, la dieta solo la cambian quien abrió la ficha y los tutores, y un familiar lee las dos cosas. Las marcas no van en `pet_events` porque la app calcula con ellas —qué tomas espera el día y cuáles faltan— y porque un evento tiene una hora y una toma no: tiene un hueco.

**Las enfermedades tienen la suya** (v0.41.0, `0018_illnesses.sql`). `pet_illnesses` guarda qué tiene, desde qué día y, en Markdown, lo que dijo el veterinario; no hay fecha de fin ni estado. No van en `pet_events` porque nada de ellas tiene hora: **el diario cuenta lo que pasa, Salud lo que se decide**. El diario la enseña el día que empezó, el calendario marca ese día con el punto rojo de las incidencias y el buscador la encuentra; Salud ya no lista las incidencias. La matriz es la de los tratamientos —la leen dueño, tutores y cuidador, la escriben dueño y tutores, un familiar no la ve— y **la fecha no puede ser futura tampoco para las políticas**, con un día de margen porque el servidor cuenta en UTC.

**Y las tomas de medicación** (v0.42.0, `0019_illness_doses.sql`). `pet_illness_medicines` es la pauta que cuelga de una enfermedad: nombre, cantidad, de una a cuatro horas, desde qué día y hasta cuál. **Una toma dada no tiene tabla propia: es una entrada de Medicación en `pet_events`** con tres columnas, `medicine_id`, `dose_slot` y `dose_day`, porque se da a una hora y esa hora es lo que se quiere guardar; así la hoja, el buscador, el calendario y los permisos del diario valen sin cambiar ninguna política de `pet_events`. **Dos móviles que marcan la misma toma dejan una sola fila** (`unique (medicine_id, dose_day, dose_slot)`), y al segundo se le dice a qué hora estaba apuntada. Borrar una medicación, o su enfermedad, deja las tomas dadas como Medicación suelta. La pauta la leen dueño, tutores y cuidador y la escriben dueño y tutores; un familiar no la ve y sí ve las tomas dadas. Medicación deja de ofrecerse en el botón flotante del diario.

**Cómo empieza y cómo acaba una pauta** (v0.43.0, `0021_illness_medicine_ends.sql`). La primera receta real era «2 pastillas, 1/4 cada 8 h»: ocho tomas que empiezan a mitad de un día, y eso no son días. `pet_illness_medicines` gana `total_doses`, `first_slot`, `last_slot` y `note`. **Una pauta tiene un solo final**, un último día o un número de tomas, y la base rechaza los dos a la vez. **Las tomas se cuentan por las dadas** y la cuenta no se guarda: se lee de `pet_events` cada vez, porque la última puede marcarla un cuidador, que no puede escribir la pauta. Ninguna política cambia.

Un apunte para quien siga: **`lib/database.types.ts` se regenera, no se parchea a mano** —lee el esquema vivo—. Su cabecera dice contra qué está generado: el esquema del 05-11-2026, con las migraciones `0001` a `0013` aplicadas, **más cinco parches a mano, `walk_author_names` (`0015`), las tres tablas y la función de las comidas (`0016`), la tabla de las enfermedades (`0018`), la de la pauta con las tres columnas de `pet_events` (`0019`) y las cuatro columnas que le añade la `0021`**, que la próxima regeneración debería reproducir; la misma cabecera trae el comando y avisa de que hay que volver a pegarla, porque el generador reemplaza el fichero entero.

## Compilación de producción

- **Nativo (iOS/Android):** se compila con [EAS Build](https://docs.expo.dev/build/introduction/) (`eas build`). **Todavía no configurado en este repo** — no existe `eas.json`; la primera build real requiere `eas init` para generarlo.
- **Web:** `expo export --platform web` genera un bundle estático desplegable en cualquier hosting estático (Vercel, Netlify, GitHub Pages, etc.).

## CI/CD

**No hay CI/CD configurado todavía.** No existe ningún workflow (por ejemplo en `.github/workflows/`) que ejecute lint, tests o builds automáticamente. Es un hueco conocido, no una omisión silenciosa.

## Documentación

- Setup de Supabase y Google OAuth: [`docs/supabase-setup.md`](docs/supabase-setup.md)
- Sistema de diseño: [`DESIGN.md`](DESIGN.md) — tokens, componentes y las reglas con nombre
- Contexto de producto: [`PRODUCT.md`](PRODUCT.md) — a quién sirve, qué está decidido y qué no
- Qué lleva cada versión: [`CHANGELOG.md`](CHANGELOG.md) — una entrada por versión, con qué cambió y por qué estaba mal
- Notas para agentes, que sirven igual a una persona: [`AGENTS.md`](AGENTS.md) en la raíz, y una por directorio para lo que solo importa allí — [`components/AGENTS.md`](components/AGENTS.md), [`components/ui/AGENTS.md`](components/ui/AGENTS.md), [`e2e/AGENTS.md`](e2e/AGENTS.md) y [`supabase/AGENTS.md`](supabase/AGENTS.md)
