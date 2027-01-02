# Run this project for a person

Instructions for an AI agent that was told "run this for me". Do the steps in order and check each one. Rules for changing the code are in [CLAUDE.md](CLAUDE.md).

The result: a chat with five AI agents at http://127.0.0.1:3040, only on this computer.

## Before you start

- **Ask the person one thing:** which model should answer? Give the choices from step 2. Decide the rest yourself.
- **Never ask for a key, a token or a password in the chat.** The person puts them into `.env` or types them in their own terminal. Do not print `.env` and do not open it with a file tool: change and check it only with the commands below.
- **Do not stop programs that you did not start**, and do not delete data (`docker compose down -v`, the `.local` folders) without a clear yes.
- **Do not open it to the network.** Leave every `127.0.0.1` in `compose.yaml` as it is.
- **The commands are for bash or zsh.** On Windows run them in Git Bash or WSL.

## 1. Check the computer

```sh
git --version
docker compose version && docker info --format '{{.ServerVersion}}'
```

- No project folder yet: `git clone https://github.com/adamchraniuk/agent-hub.git && cd agent-hub`
- `docker info` fails: Docker is not installed or not running. Ask the person to install or start [Docker Desktop](https://www.docker.com), or use the way [without Docker](#without-docker).
- These ports must be free: 3010, 3020, 3030, 3040, 3050, 3060, 5176, and without Docker also 3006 and 3070. `lsof -nP -iTCP:3040 -sTCP:LISTEN` (macOS), `sudo ss -ltnp 'sport = :3040'` (Linux) or `netstat -ano | findstr :3040` (Windows) shows who has one. If one is taken, tell the person by which program and ask. The ports cannot be changed. If it is Agent Hub itself, it already runs: go to step 4.

## 2. Choose the model

```sh
[ -f .env ] || cp .env.example .env
```

Set `MODEL`, here to `claude-code:haiku`, without reading the file:

```sh
sed -i.bak 's|^MODEL=.*|MODEL=claude-code:haiku|' .env && rm .env.bak
```

Then ask the person to open `.env` in their editor and fill in the secret:

| The person has | `MODEL` | The secret in `.env` |
|---|---|---|
| a Claude subscription | `claude-code:haiku` | `CLAUDE_CODE_OAUTH_TOKEN`; they run `claude setup-token` in their own terminal and paste the result |
| an Anthropic API key | `anthropic:claude-haiku-5-5` | `ANTHROPIC_API_KEY` |
| a Google, OpenAI or xAI key | `google:<model>`, `openai:<model>`, `xai:<model>` | `GOOGLE_GENERATIVE_AI_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY` |
| nothing, only wants to look | empty | none |

Without a model the pages work, the PC builder and the plot agent give prepared demo answers, and office supplies and translations do not work. The invoices need one only to answer questions and to read PDFs and pictures; the list, the checks and the approval work without it.

Check that the secret is there without showing it: `grep -cE '^(CLAUDE_CODE_OAUTH_TOKEN|[A-Z_]*API_KEY)=.+' .env` must print 1 or more, unless `MODEL` is empty.

## 3. Start

```sh
docker compose up -d --build
```

The first build downloads and builds everything and takes several minutes. Run the command in the background, or with the longest time limit that your tool allows. If the tool stopped it, run the same command again: the finished parts are kept. Then wait until the state is `healthy`:

```sh
docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q agent-hub)"
```

`starting` is normal for the first minute. If it is `unhealthy`, or the container restarts, read `docker compose logs --tail 100` (the apps are in `agent-hub`, Postgres in `database`).

## 4. Check that it works

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3040/    # 307: it sends a new visitor to the login service
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3050/login    # 200
docker compose logs agent-hub | grep -iE 'error|brakuje|bez modelu'
```

If you have a browser, open http://127.0.0.1:3040 and send "Build me an office PC for up to 5000 PLN". An answer with a list of parts means that it works. Otherwise ask the person to do it.

## 5. The person's account

Anyone who opens the page can chat as a guest. The first account is the admin's, who sees everything. It asks for a password, so the person runs it in their own terminal, in this folder:

```sh
docker compose exec agent-hub bun run --cwd apps/auth admin you@example.com
```

The password needs at least 10 characters. Then they sign in at http://127.0.0.1:3050/login.

## 6. Tell the person

In a few sentences, in their language:

- the address, http://127.0.0.1:3040, and which model answers;
- the command from step 5, if they have no account yet;
- one message to try for each agent: "Do you have A4 printer paper?", "Build me an office PC for up to 5000 PLN", "Show me the plot 326201_1.4119.16/9", "Correct: Yesterday I goed to the shop", "What is missing for Kwarcowa Piekarnia last month?";
- the invoice assistant answers in the chat, and also has a page of its own for people with an account: http://127.0.0.1:3060. All its data is made up;
- to save a copy of the key of the invoice files in their password manager, because without it nobody opens those files again. They run `docker compose exec agent-hub cat /data/invoice-assistant/originals.key` in their own terminal; do not run it yourself. Without Docker the key is in `apps/invoice-assistant/.local/originals.key`;
- how to stop it: `docker compose down`. The data stays, and `docker compose up -d` starts it again. Without Docker it is Ctrl+C in the terminal where it runs.

## When something is wrong

| What you see | What to do |
|---|---|
| `port is already allocated` | Another program has the port, see step 1. |
| The build ends with `Killed` or exit code 137 | Docker has too little memory. Ask the person to give it more in Docker Desktop, Settings, Resources. |
| `no space left on device` (`ENOSPC`) | Docker's own disk is full, even when the computer has space. The build needs about 5 GB free. Show the person `docker system df` and ask what may go. `docker builder prune` removes only the build cache. Do not remove images or volumes of other projects. |
| An agent answers that the model is not available, or gives no answer | Check `MODEL` and its secret in `.env`, then `docker compose up -d`. A subscription may also have reached its limit. |
| The browser shows a signed-out page under `localhost` | Use `http://127.0.0.1:3040`. The login works only for that address. |
| The logs say that the database refuses the password (`odrzuca hasło`) | `DATABASE_PASSWORD` was changed after the first start. Put the old one back, or give the database the new one: the person runs `docker compose exec database psql -U agent_hub -c "\password"` and then `docker compose up -d`. |
| You changed `.env` and nothing changed | `docker compose up -d`; `restart` does not read `.env` again. |

To update: `git pull && docker compose up -d --build`. Versions up to 29 December 2026 kept the data in SQLite files, and the new one does not read them: if the person has such data, ask before you update.

## Without Docker

For macOS and Linux with [Bun](https://bun.sh) 1.4 or newer, Node.js, `make` and a C compiler. The model comes from [Claude Code](https://code.claude.com) logged in on this computer.

```sh
bun install
bun run build
CHAT_MODEL=claude-code:haiku bun run start    # keeps running; Ctrl+C stops it
```

Ask the person to run the last command in a terminal of their own: a program that you start in the background may stop when your session ends. It is ready when http://127.0.0.1:3050/login answers 200 and http://127.0.0.1:3040 answers 307. Postgres comes with `bun install`. The first start builds Redis from source and may take a few minutes. The account from step 5 is made with `bun run --cwd apps/auth admin you@example.com`, while the system runs. The file `.env` from step 2 is only for Docker. Here every agent uses the Claude Code login without any setting, except the office supplies, which need the `CHAT_MODEL` in the command; for another model each app has its own `.env.example`.
