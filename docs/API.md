# Family Planner API

The HTTP API behind the app: sign in, then read and change the planner, one item at a time or all at once.

| Method | Path | Does | Needs a session |
|---|---|---|---|
| `GET` | [`/api/login`](#get-apilogin) | Says whether this deployment has a login | No |
| `POST` | [`/api/login`](#post-apilogin) | Signs in | No |
| `DELETE` | [`/api/login`](#delete-apilogin) | Signs out | No |
| `GET` | [`/api/<section>`](#get-apisection) | Lists a section, such as `/api/tasks` | Yes |
| `POST` | [`/api/<section>`](#post-apisection) | Adds an item | Yes |
| `GET` | [`/api/<section>/<id>`](#get-apisectionid) | Reads an item | Yes |
| `PATCH` | [`/api/<section>/<id>`](#patch-apisectionid) | Changes an item | Yes |
| `DELETE` | [`/api/<section>/<id>`](#delete-apisectionid) | Deletes an item | Yes |
| `GET` | [`/api/settings`](#get-apisettings) | Reads the settings (income, water…) | Yes |
| `PATCH` | [`/api/settings`](#patch-apisettings) | Changes the settings | Yes |
| `GET` | [`/api/planner`](#get-apiplanner) | Loads the whole planner | Yes |
| `PUT` | [`/api/planner`](#put-apiplanner) | Saves the whole planner | Yes |

To change one thing, use the section endpoints. `/api/planner` is what the app itself uses: it replaces everything at once.

## Basics

- **Base URL:** wherever the app runs, for example `http://localhost:3000` (`npm run dev`) or the port in `APP_PORT` (Docker).
- **Format:** JSON in and out. A request with a body must send `Content-Type: application/json` (otherwise `415`) and at most 5 MB (otherwise `413`).
- **Errors:** `{ "error": "<message>" }` with the status codes listed below. Exceptions: a `409` from `PUT /api/planner` normally carries the stored planner, and a method that isn't supported (`405`) has no JSON body.
- **Caching:** the routes' own responses are sent with `Cache-Control: no-store`.
- **Other websites:** no CORS headers are sent, so browser code on another origin can't read the API. Scripts and servers can use it.
- **Versioning:** none. The API is the app's own backend and changes along with it.

## Signing in

Accounts live in Supabase Auth. A session is one or more httpOnly cookies named `family-planner-auth` (long ones are split into `family-planner-auth.0`, `.1`…). There are no API keys or bearer tokens.

- Only confirmed accounts whose email is in `ALLOWED_EMAILS` get in.
- **Keep the cookies up to date.** Sessions are renewed as you use them, and any response from a route that needs a session may set new cookies.
- Cookies are marked `Secure` when the request arrives over HTTPS (`X-Forwarded-Proto` from a proxy counts).
- When neither `SUPABASE_URL` nor `SUPABASE_ANON_KEY` is set there is no login, and **anyone who can reach the server can read and change the planner**.

These answers are the same for every route that needs a session:

| Status | Meaning |
|---|---|
| `401` | Not signed in, the session has ended, or the account is no longer in `ALLOWED_EMAILS` |
| `500` | Database error, including a database that doesn't answer (after 5 to 10 seconds). Details are in the server log |
| `502` | The session can't be checked: Supabase is unreachable or busy, or the Supabase settings are wrong |
| `503` | No database is configured (`DATABASE_URL`); the app then keeps data in the browser only |

## Example

Add a task. Save this as `add-task.mjs` and run it with Node 20 or later:

```js
const URL = process.env.PLANNER_URL ?? "http://localhost:3000";
const cookies = new Map();

async function api(method, path, body) {
  const res = await fetch(URL + path, {
    method,
    headers: { "Content-Type": "application/json", Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
    body: body && JSON.stringify(body),
  });
  // Keep the session up to date: any response may renew it
  for (const c of res.headers.getSetCookie()) {
    const [, name, value] = c.match(/^([^=]+)=([^;]*)/);
    if (value) cookies.set(name, value); else cookies.delete(name);
  }
  return { status: res.status, body: await res.json() };
}

const { EMAIL: email, PASSWORD: password } = process.env;
const login = await api("POST", "/api/login", { email, password });
if (login.status !== 200) throw new Error(login.body.error);

const added = await api("POST", "/api/tasks", { title: "Water the plants", date: "2027-01-02" });
if (added.status !== 201) throw new Error(added.body.error);
console.log("Added", added.body.item);

await api("DELETE", "/api/login");
```

```bash
read -rp "Email: " EMAIL; read -rsp "Password: " PASSWORD; echo
EMAIL="$EMAIL" PASSWORD="$PASSWORD" node add-task.mjs
```

---

## `GET /api/login`

Whether this deployment has a login. It doesn't say whether *you* are signed in; for that, see if `GET /api/planner` answers `401`.

**200**

```json
{ "enabled": true }
```

## `POST /api/login`

```json
{ "email": "you@example.com", "password": "…" }
```

| Status | Meaning |
|---|---|
| `200` | Signed in: `{ "ok": true }` and the session cookies |
| `400` | `email` or `password` is missing or not a string, or the body isn't a JSON object |
| `401` | Wrong email or password. Answered after a one-second delay |
| `403` | The email isn't confirmed yet, or the account isn't in `ALLOWED_EMAILS`; `error` says which |
| `404` | No login is configured |
| `429` | Supabase's rate limit was reached |
| `500` | `SUPABASE_URL` or `SUPABASE_ANON_KEY` is missing or wrong; the server log says which problem |
| `502` | Supabase can't be reached |

There is no endpoint for signing up or resetting a password. That happens in Supabase.

## `DELETE /api/login`

Ends this session in Supabase and clears its cookies. Sessions on other devices carry on.

**200** `{ "ok": true }`, also when you weren't signed in. If Supabase can't be reached, the cookies are cleared but the session itself isn't ended.

## `GET /api/<section>`

`<section>` is any of the [lists](#the-planner-object), spelled the same way: `/api/tasks`, `/api/doseLogs`, `/api/serviceRecords`…

**200** All its items, in the planner's order. There is no filtering or paging.

```json
{ "items": [{ "id": "k3x9…", "title": "Water the plants", "date": "2027-01-02", "done": false }], "version": 121 }
```

**404** The section doesn't exist, or nothing has been saved yet. The app saves a first planner when it's opened.

`version` is the planner's version, as in `/api/planner`. You don't need it here: changes to single items are applied one after another, so they can't overwrite each other.

## `POST /api/<section>`

Adds an item at the end. Send its [fields](#fields); optional ones and those with a default can be left out.

```json
{ "title": "Water the plants", "date": "2027-01-02" }
```

| Status | Meaning |
|---|---|
| `201` | `{ "item": { … }, "version": 122 }`, with the defaults filled in |
| `400` | A field is missing, unknown or has the wrong kind of value; `error` says which |
| `404` | The section doesn't exist, or nothing has been saved yet |
| `409` | You sent an `id` that is already used. Leave `id` out to get a new one |

## `GET /api/<section>/<id>`

**200** `{ "item": { … }, "version": 122 }` · **404** no such item

## `PATCH /api/<section>/<id>`

Send only what changes. It's a [JSON merge patch](https://www.rfc-editor.org/rfc/rfc7396): `null` removes a field, objects such as `log` are merged, and lists are replaced whole.

```json
{ "done": true, "doneOn": "2027-01-02", "memberId": null }
```

| Status | Meaning |
|---|---|
| `200` | `{ "item": { … }, "version": 123 }` |
| `400` | A field you sent is unknown or invalid, you removed a required one, or tried to change `id`. Nothing was changed |
| `404` | No such item |

## `DELETE /api/<section>/<id>`

**200** `{ "version": 124 }` · **404** no such item

There is no undo, and items that point to the deleted one are left as they are.

## `GET /api/settings`

**200** `{ "settings": { "income": 5000, "water": { "2027-01-02": 5 } }, "version": 124 }` · **404** nothing has been saved yet

## `PATCH /api/settings`

A merge patch, as for items. This sets one day's water and keeps the other days:

```json
{ "water": { "2027-01-02": 6 } }
```

**200** `{ "settings": { … }, "version": 125 }` · **400** unknown or invalid field · **404** nothing has been saved yet

## What single changes don't do

- **No side effects.** Adding a dose log doesn't lower the medication's `quantityLeft`, a service record doesn't update the car's `mileage`, and a second weigh-in on the same day doesn't replace the first. The app does those itself, so make both changes.
- **References aren't checked.** A `memberId` that doesn't exist is accepted.
- **Open browsers catch up when you return to the tab.** If one had unsaved edits, the server's version wins there and the edits are kept in that browser as a backup.

## `GET /api/planner`

**200**

```json
{
  "data": { "members": [], "tasks": [], "income": 0, "water": {} },
  "version": 120,
  "updatedAt": "2026-12-31T21:56:22.018Z"
}
```

`data` is shortened here: see [The planner object](#the-planner-object). Keep `version`; you need it to save.

| Status | Meaning |
|---|---|
| `404` | Nothing has been saved yet. Create the planner with `version: 0` |

## `PUT /api/planner`

Replaces the whole planner, if nobody has saved since the version you loaded.

```json
{ "version": 120, "data": { … } }
```

- `version`: the one you last loaded or were given by a save. `0` creates the planner, and only works when there is none.
- `data`: the **complete** planner object: every list (empty ones too), `income` and `water`.

> **This replaces everything**, so always start from what `GET` returned. A list you leave out is refused, but an empty one deletes that section, and optional settings you leave out are removed. There is no undo on the server; export a backup in Settings first.

**200**

```json
{ "version": 121, "updatedAt": "2027-01-01T15:04:05.000Z" }
```

| Status | Meaning |
|---|---|
| `400` | The body isn't a JSON object, `version` isn't valid, something required in `data` is missing, an item has no `id`, or some text can't be stored (NUL characters); `error` says which |
| `409` | Someone else saved first and nothing was changed. The body is the stored planner, `{ data, version, updatedAt }`: apply your change to it and save again with its `version`. If the planner no longer exists, the body is `{ "error": "Conflict" }`: create it with `version: 0` |

The other fields inside each item aren't checked here, unlike in the section endpoints.

## The planner object

The exact fields and types are in [`lib/types.ts`](../lib/types.ts) (`PlannerState`).

**Lists.** `GET` always includes all of them, empty or not, in the order they were saved. Each item has a string `id`, chosen by the client and unique within its list.

| Key | Items |
|---|---|
| `members` | People in the household. Other items point to them with `memberId` |
| `policies` | Insurance policies |
| `infos` | Emergency contacts, doctors, documents and other important info |
| `medications` | Medications, with their schedule and pills left |
| `doseLogs` | Doses taken or skipped (`medicationId`, `date`, `time`, `status`) |
| `tasks` | To-dos |
| `habits` | Habits, with a `log` of date → done |
| `events` | Calendar events |
| `groceries` | Shopping list |
| `routines` | Morning and night routine steps, with a `log` of date → done |
| `workouts` | Workout entries |
| `weights` | Weigh-ins, in the unit given by `weightUnit` |
| `symptoms` | Symptom timeline: symptoms, temperatures and medicines given. See [Symptoms](#symptoms) |
| `notes` | Notes |
| `bills` | Monthly bills, with the months paid |
| `expenses` | Expenses |
| `vehicles` | Cars. `policyId` points to an insurance policy |
| `serviceRecords` | Car services (`vehicleId`) |

### Fields

What `POST` accepts for each list, besides `id`. Allowed values are in [`lib/schema.ts`](../lib/schema.ts), and a `400` tells you what a field must be.

| Section | Required | Default when left out (empty text unless shown) | Optional |
|---|---|---|---|
| `members` | `name` | `relationship` (`Other`), `dob`, `allergies`, `bloodType`, `phone`, `email`, `color` (`#5f7a6b`), `notes` | `isDriver`, `licenseNumber`, `licenseExpiry` |
| `policies` | `type`, `provider` | `policyNumber`, `groupNumber`, `coveredMemberIds` (`[]`), `premium` (`0`), `renewalDate`, `notes` | `plan`, `startDate`, `phone` |
| `infos` | `category`, `label` | `detail`, `notes` | `expiryDate`, `memberId` |
| `medications` | `memberId`, `name`, `times`, `quantityLeft` | `dosage`, `schedule` (`daily`), `instructions`, `prescriber`, `pharmacy`, `refillDate` | `customDays`, `startDate`, `endDate` |
| `doseLogs` | `medicationId`, `date`, `time`, `status` | – | – |
| `tasks` | `title`, `date` | `done` (`false`) | `memberId`, `doneOn` |
| `habits` | `name` | `log` (`{}`) | – |
| `events` | `title`, `date`, `time` | – | `memberId`, `endTime`, `endDate`, `location`, `notes`, `done`, `allDay`, `icsUid` |
| `groceries` | `name` | `category` (`Other`), `qty` (`1`), `done` (`false`) | – |
| `routines` | `label`, `period` | `log` (`{}`) | – |
| `workouts` | `date`, `exercise` | `type`, `sets`, `reps`, `done` (`false`) | – |
| `weights` | `memberId`, `date`, `weight` | – | `note` |
| `symptoms` | `memberId`, `date`, `time`, `kind` | – | `name`, `severity`, `tempF`, `method`, `note` |
| `notes` | `updatedAt` | `title`, `body` | – |
| `bills` | `name`, `amount`, `dueDay` | `paidMonths` (`[]`) | – |
| `expenses` | `label`, `amount`, `date` | `category` (`Other`) | – |
| `vehicles` | `name` | `make`, `model`, `year`, `color`, `plate`, `vin`, `fuel` (`Gas`), `driverIds` (`[]`), `mileage` (`0`), `notes` | `mileageDate`, `policyId`, `registrationExpiry`, `inspectionDue`, `oilEveryMiles`, `oilEveryMonths`, `tireSize`, `roadsidePhone` |
| `serviceRecords` | `vehicleId`, `date`, `kind` | `shop`, `notes` | `mileage`, `cost` |

All-day events need `allDay: true`, `time: "00:00"`, `endTime: "00:00"` and an `endDate` that is the day *after* the last one.

### Symptoms

One entry per symptom, reading or medicine. Entries with the same person, date and time are shown together.

| `kind` | Also needs | Can have |
|---|---|---|
| `symptom` | `name`, such as `"Cough"` | `severity`: `mild`, `moderate` or `severe` |
| `temperature` | `tempF`, always in **°F**, from 85 to 115 | `method`: `Ear`, `Forehead`, `Oral`, `Armpit` or `Rectal` |
| `medicine` | `name` | |
| `clear` ("no symptoms") | | |

All of them can have a `note`. For example, `POST /api/symptoms`:

```json
{ "memberId": "k3x9…", "date": "2027-01-02", "time": "08:15", "kind": "temperature", "tempF": 101.3, "method": "Ear" }
```

- `GET /api/symptoms` returns entries in the order they were added. Sort by `date` and `time` for a timeline.
- To convert from Celsius: `tempF = C × 1.8 + 32`.
- Logging a medicine here doesn't change `medications` or `doseLogs`.
- The app's guidance ("Call the doctor") is worked out in the browser and isn't part of the API.
- For the app to treat a symptom as a warning sign, use its exact name from `WARNING_SIGNS` in [`lib/symptoms.ts`](../lib/symptoms.ts) (upper or lower case).

### Settings

Returned as they were saved; the optional ones can be missing.

| Key | Type | Meaning |
|---|---|---|
| `income` | number | Monthly income |
| `water` | date → number | Glasses of water per day |
| `waterGoal` | number, optional | Glasses per day; 8 when missing |
| `weightUnit` | `"lb"` or `"kg"`, optional | `"lb"` when missing. Changing it doesn't convert `weights` |
| `tempUnit` | `"F"` or `"C"`, optional | How the app shows temperatures; `"F"` when missing. `tempF` stays in °F |
| `quotes` | date → string, optional | The family's own quote for a day |
| `introDismissed` | boolean, optional | Whether the "starter examples" banner was closed |

`PUT /api/planner` also stores any other key you send. `PATCH /api/settings` refuses it.

**Formats.** Dates are `YYYY-MM-DD`, months `YYYY-MM` and times `HH:MM` (24-hour), all in the household's local time. Only `updatedAt` in API responses is a UTC timestamp.

## Where the code is

- [`app/api/`](../app/api): the routes. `[section]` serves every list
- [`lib/schema.ts`](../lib/schema.ts): the fields each section accepts, and the checks
- [`lib/api.ts`](../lib/api.ts): what the routes share: session check, reading the body, errors
- [`lib/auth.ts`](../lib/auth.ts): sessions. A new route that touches data must use `withPlanner()` from `lib/api.ts`, because the middleware doesn't cover `/api`
- [`lib/db.ts`](../lib/db.ts): storage
- [`lib/store.ts`](../lib/store.ts): `usePlanner()`, the app's own client, which handles offline edits and `409`
