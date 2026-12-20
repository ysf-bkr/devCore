# DevCore v0.1.0

[English](README.md) | **Türkçe**

**OpenCode** üzerine inşa edilmiş **Bağımsız Orkestrasyon ve Arka Plan Yönetim Katmanı**.

DevCore, OpenCode'un üzerinde çalışır ve şunları sağlar:
- **Deterministik planlama** — doğrulama, yönlendirme ve çizelgeleme ile
- **Kanıt tabanlı doğrulama** — PASS yalnızca komutlar 0 çıkış verdiğinde
- **OpenCode-yerlisi entegrasyon** — birincil orkestratör + 6 uzman alt-ajan, slash komutları ve skill'ler
- **SQLite tracker** (`node:sqlite`) — değiştirilemez denetim izi, dosya-çakışması tespiti, paralel gruplar ve lease heartbeat'leri ile

| Ajan | Rol |
| --- | --- |
| **DevCore** | Birincil orkestratör — planlar, yönlendirir, çizelgeler, görevlendirir, kanıtı inceler (asla kaynak kod yazmaz) |
| **Backend** | Rust, Go, Node.js, Python, Java, C#, PHP, Kotlin, Ruby, Elixir, C++, Scala |
| **Frontend** | React, Next.js, Vue, Nuxt, Angular, Svelte, Astro, HTML, CSS, TypeScript |
| **Database** | PostgreSQL, MySQL, SQLite, MongoDB, Redis, Cassandra |
| **Mobile** | React Native, Expo, Flutter, Dart, Swift, Kotlin, Android, iOS |
| **Security** | OWASP, auth, pentest, secrets, bağımlılık güvenliği |
| **Tester** | Birim, entegrasyon, E2E, regresyon, performans, kanıt doğrulama |

## Hızlı Başlangıç

OpenCode Node.js ile gelir — kurulum için **Python gerekmez**.

```bash
# Proje kökünüze kurun (lokal .opencode/ + .devcore/)
curl -sL https://raw.githubusercontent.com/ysf-bkr/devCore/main/install.mjs -o /tmp/dc-install.mjs
node /tmp/dc-install.mjs

# Ya da OpenCode keşfini global kurun (~/.config/opencode/), proje bazlı durum .devcore/'da kalır
node /tmp/dc-install.mjs --global

# DevCore'u projenizde başlatın (OpenCode içinde)
/devcore
```

Aynı davranışa sahip alternatifler: `install.py` (Python), `install.sh` (bash),
`install.ps1` (PowerShell).

## Tek-Prompt Kurulum (OpenCode'a yapıştırın)

Bu prompt'u OpenCode'a **proje kökünüzdeyken** (veya bu repo'nun içindeyken)
yapıştırın; kurulumu, yapılandırmayı ve doğrulamayı sizin için yapar:

```text
Install DevCore in this project. Bundle: if a DevCore repo is already available
locally, use it; otherwise run
`git clone --depth 1 https://github.com/ysf-bkr/devCore.git /tmp/devcore-bundle`.
Then run `node <bundle-dir>/install.mjs` from my project root. Use the bundled
default models unless I explicitly name others (--model Agent=provider/model).
After the install, verify: .devcore/install.json exists and lists 7 agents and
1 plugin, and `opencode debug agents` shows DevCore (primary) plus Backend,
Frontend, Database, Mobile, Security, Tester (subagents). Then tell me to finish
with `opencode service restart` and `/devcore` to initialize the project.
Never commit or push anything.
```

Aynı akış global olarak da çalışır: keşfi `~/.config/opencode/` altına kurmak
için `--global` verin (plugin runtime adapter proje-lokal kalır).

## Mimari

```
┌─────────────────────────────────────────────────────────────┐
│                    DevCore Orchestrator                      │
│  Planning · Routing · Scheduling · Background Management    │
└─────────────────────────┬───────────────────────────────────┘
                          │ OpenCode Runtime
                          ▼
              ┌───────────────────────┐
              │  Development Environment │
              │  Project Files · Git   │
              │  Terminal · Tests · Build │
              └───────────┬───────────┘
                          │
                          ▼
              ┌───────────────────────┐
              │    DevCore SQLite     │
              │ Assignments · Events  │
              │ Evidence · Leases     │
              └───────────────────────┘
```

## Temel İlkeler

| İlke | Uygulama |
| --- | --- |
| **Orkestratör asla kod yazmaz** | İzinler kaynak dosyalara edit'i reddeder |
| **Uzmanlar asla doğrulamaz** | Doğrulama komutlarını tracker çalıştırır |
| **Tester asla üretim kodu yazmaz** | İzinler test dosyası dışında edit'i reddeder |
| **PASS yalnızca exit 0 ile** | Tracker kayıtlı komutu yeniden çalıştırır |
| **Kanıt değiştirilemez** | SQLite WAL + yalnızca-ekleme olay günlüğü |
| **Paralel güvenlik** | Dosya sahipliği + izole komutlar |

## Komutlar

| Komut | Ajan | Açıklama |
| --- | --- | --- |
| `/devcore` | DevCore | Projeyi başlat, AGENTS.md ve tasks/ oluştur |
| `/plan <istek>` | DevCore | tasks/PLAN.md içinde doğrulanmış görev planı oluştur |
| `/dispatch [--parallel N] [--strict]` | DevCore | Yönlendirme kontrolü, çizelgeleme, uzmanlara görevlendirme |
| `/verify <TASK-N> [PASS\|FAIL]` | Tester | Doğrulama komutunu çalıştır, kanıtı kaydet |
| `/status [--ready] [--coverage]` | DevCore | Görev ilerlemesi, hazır görevler, doğrulama kapsamı |
| `/openapi <spec> [--task TASK-N]` | DevCore | OpenAPI/Swagger doğrula (8 deterministik kontrol) |
| `/security-scan [yol]` | Security | Desen tabanlı SAST (secrets, injection, XSS, crypto) |

## Kurulum

**`install.mjs` (Node.js) birincil kurulumcudur** — OpenCode Node ile geldiği
için Python gerekmez. `install.py` / `install.sh` / `install.ps1` aynı
davranışa sahip alternatiflerdir. Kurulumcu **lokal** (varsayılan) ve
**`--global`** OpenCode keşfini destekler:

```
# OpenCode keşfi (projede .opencode/, --global ile ~/.config/opencode/)
├── agents/              # 7 ajan tanımı (DevCore + 6 alt ajan)
├── commands/            # 7 slash komutu
├── skills/              # 15 teknoloji skill'i
└── plugins/             # devcore.ts — tipli tracker araçları (deneysel; yalnızca lokal kurulum)

# DevCore motoru ve durumu (proje kökünde .devcore/)
├── database/            # Planlanmış SQLite şema + migrasyonlar (BAĞLI DEĞİL — bkz. database/README.md)
├── instructions/        # Skill otomatik-yükleme talimatları
├── scripts/             # 7 deterministik motor (.mts)
├── templates/           # AGENTS.md şablonu + tasks/ şablonları
├── vendor/              # Çevrimdışı paketlenmiş bağımlılıklar (yaml)
├── install.json         # Makine-okunur kurulum kaydı
└── tracker.db           # SQLite veritabanı (init ile oluşur)
```

Mevcut `opencode.json` dosyanız korunur — kurulumcu yalnızca `instructions`
girdisini, `/devcore` komutunu ve (lokal modda) `.opencode/plugins/` altındaki
plugin dosyasını ekler. Agents, commands ve skills OpenCode keşif
bileşenleridir; diğer proje ayarlarına dokunulmaz. Yeniden kurulum, önceki
agents/skills/commands/scripts dosyalarını `.devcore/.backups/` altına yedekler.

## Doğrulama

```bash
# Tüm regresyon paketini çalıştır
bash verify.sh
```

Paket şunları doğrular: sözdizimi, kurulum yolları, tracker kapıları, güvenlik
taraması, plan/router/scheduler kapıları, OpenAPI motoru, plugin runtime
adapter ve çapraz-dosya tutarlılığı.

## Dokümantasyon

- [ARCHITECTURE.md](ARCHITECTURE.md) — Sistem mimarisi, runtime adapter deseni, veri akışı
- [CONTRIBUTING.md](CONTRIBUTING.md) — Geliştirme kurulumu, doğrulama paketi, katkı kuralları
- [CHANGELOG.md](CHANGELOG.md) — Sürüm geçmişi
- [ROADMAP.md](ROADMAP.md) — Aşamalı yol haritası, test-önce dönüm noktalarıyla
- [SECURITY.md](SECURITY.md) — Güvenlik modeli, tehdit modeli, güvenlik açığı bildirimi
- [docs/AUDIT.md](docs/AUDIT.md) — Doğrulama zincirinin tarihli denetimi (kanıt sınıfları `[V]`/`[I]`/`[N]`)
- [docs/AGENT-ROADMAP.md](docs/AGENT-ROADMAP.md) — Ajan yetenek yol haritası, test sınıflarıyla
- [plugins/devcore/README.md](plugins/devcore/README.md) — Plugin runtime adapter (tipli `devcore_*` araçları)
- [core/README.md](core/README.md) — Planlanmış runtime-bağımsız motor kodu (BAĞLI DEĞİL)
- [database/README.md](database/README.md) — Planlanmış veritabanı şeması (BAĞLI DEĞİL)
- [README.md](README.md) — English readme

## Lisans

MIT — bkz. [LICENSE](LICENSE)
