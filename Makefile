# SMQR Pay monorepo: API (apps/api), shared verifier (packages/smqr), React Native CLI app (apps/mobile).
# Run from the repo root. `make` or `make help` lists everything.
# Written for the GNU Make 3.81 that ships with macOS: no .ONESHELL, .RECIPEPREFIX or != here.

NPM ?= npm
NPX ?= npx
GRADLE ?= ./gradlew
ADB ?= adb
DOCKER_COMPOSE ?= docker compose

# ---------- paths ----------
API_DIR ?= apps/api
API_ENV ?= $(API_DIR)/.env
API_PORT ?= 8080
API_URL ?= http://localhost:$(API_PORT)
MOBILE_DIR ?= apps/mobile
WEB_DIR ?= website
ANDROID_DIR = $(MOBILE_DIR)/android
IOS_DIR = $(MOBILE_DIR)/ios

# ---------- mobile settings ----------
ANDROID_APP_ID ?= ug.smqr.pay
APP_ID ?= $(ANDROID_APP_ID)
IOS_WORKSPACE ?= SmqrPay.xcworkspace
IOS_SCHEME ?= SmqrPay
IOS_UDID ?=
IOS_DESTINATION ?= generic/platform=iOS Simulator
# CocoaPods through Bundler only once the app pins it with a Gemfile.lock; otherwise the Homebrew pod.
POD ?= $(if $(wildcard $(MOBILE_DIR)/Gemfile.lock),bundle exec pod,pod)

# Optional copy name: make apk name=smqr-pay-v0.1.apk
name ?=
# Recipient for make api-sms: make api-sms to=0772123456 msg="hello"
to ?=
msg ?=

ANDROID_GRADLE = cd "$(ANDROID_DIR)" && $(GRADLE)
DEBUG_APK = $(ANDROID_DIR)/app/build/outputs/apk/debug/app-debug.apk
RELEASE_APK = $(ANDROID_DIR)/app/build/outputs/apk/release/app-release.apk
RELEASE_AAB = $(ANDROID_DIR)/app/build/outputs/bundle/release/app-release.aab
PODS_MANIFEST = $(IOS_DIR)/Pods/Manifest.lock

# Reads one KEY from apps/api/.env (empty when absent). Used to pick the worker and the test database.
env_value = $$(grep -E '^$(1)=' "$(API_ENV)" 2>/dev/null | tail -1 | cut -d= -f2-)

# Every connected Android device or emulator, or a clear failure when there is none.
define adb_devices
$(ADB) start-server >/dev/null; \
devices=$$($(ADB) devices | awk 'NR > 1 && $$2 == "device" { print $$1 }'); \
if [ -z "$$devices" ]; then echo "No Android devices or emulators connected"; exit 1; fi
endef

.DEFAULT_GOAL := help
.PHONY: help setup deps deps-api deps-mobile info check typecheck lint test clean reset \
        api-env api-dev api-worker dev api-build api-start api-migrate api-seed api-seed-demo api-keygen \
        api-test api-test-unit api-typecheck api-health api-sms api-clean \
        services services-stop services-status docker-up docker-down docker-logs docker-ps \
        check-android check-ios check-ios-workspace start start-clean android android-reinstall \
        reverse ios pods build-android apk bundle ios-build build-ios install install-debug \
        mobile-test mobile-lint mobile-typecheck mobile-check clean-android clean-ios devices \
        screenshots deps-web web-dev web-build web-preview web-typecheck web-sync

help:
	@echo "SMQR Pay commands (run from the repo root)"
	@echo ""
	@echo "Setup"
	@echo "  make setup             One-time Mac setup: Postgres, Redis, .env, migrations, demo data"
	@echo "  make deps              Install npm packages for the API, the mobile app and the website"
	@echo "  make info              Show paths and settings"
	@echo ""
	@echo "API (apps/api, reads $(API_ENV))"
	@echo "  make dev               API with reload, plus the job worker when a real payment provider is set"
	@echo "  make api-dev           API only, with reload"
	@echo "  make api-worker        Job worker only (sends SMS, push, payouts). Not used with PAYMENT_PROVIDER=fake"
	@echo "  make api-migrate       Apply database migrations"
	@echo "  make api-seed          Add demo users and merchants (development only)"
	@echo "  make api-seed-demo     Add shops, customers, stickers and 45 days of payments for the portal"
	@echo "  make api-keygen        Print fresh secrets for .env"
	@echo "  make api-sms to=07...  Send one test SMS through the configured provider (real SMS with egosms)"
	@echo "  make api-health        Check $(API_URL)/readyz"
	@echo "  make api-build         Compile the shared library and the API to dist/"
	@echo "  make api-start         Run the compiled API (after api-build)"
	@echo "  make api-test          All API tests (uses the smqr_test database from your .env)"
	@echo "  make api-test-unit     API tests that need no database (EgoSMS, MarzPay adapter)"
	@echo "  make api-typecheck     TypeScript checks for the API and shared library"
	@echo ""
	@echo "Local services"
	@echo "  make services          Start Postgres 16 and Redis with Homebrew"
	@echo "  make services-stop     Stop them"
	@echo "  make services-status   Show whether they are running"
	@echo "  make docker-up         Full stack in Docker (Postgres, Redis, API, worker, nginx). Needs POSTGRES_PASSWORD"
	@echo "  make docker-down       Stop the Docker stack (data volumes are kept)"
	@echo "  make docker-logs       Follow API and worker logs"
	@echo ""
	@echo "Mobile (apps/mobile)"
	@echo "  make start             Start Metro"
	@echo "  make start-clean       Start Metro with an empty cache"
	@echo "  make android           Build and run the Android debug app"
	@echo "  make android-reinstall Remove the app and its data, then run Android debug"
	@echo "  make reverse           Forward Metro (8081) and the API ($(API_PORT)) to USB devices"
	@echo "  make ios               Install pods if needed, then run iOS debug"
	@echo "  make pods              Install or refresh iOS pods"
	@echo "  make build-android     Build the Android debug APK"
	@echo "  make apk               Build the Android release APK"
	@echo "  make bundle            Build the Android release AAB"
	@echo "  make ios-build         Build iOS Release for the simulator"
	@echo "  make install           Build and install the release APK on connected devices"
	@echo "  make install-debug     Build and install the debug APK on connected devices"
	@echo "  make mobile-check      Typecheck, lint and test the app"
	@echo "  make devices           List Android devices and iOS simulators"
	@echo "  make screenshots       Capture app screenshots from the booted iOS simulator (Metro must run)"
	@echo ""
	@echo "Website ($(WEB_DIR), static React site)"
	@echo "  make web-dev           Website dev server"
	@echo "  make web-build         Static build into $(WEB_DIR)/dist, deployable on any host"
	@echo "  make web-preview       Serve the static build locally (admin portal at /portal/)"
	@echo "  make web-sync          Copy the verifier from packages/smqr into the website"
	@echo ""
	@echo "Everything"
	@echo "  make check             Typecheck, lint and test the API and the app"
	@echo "  make clean             Clean API, Android and iOS build outputs"
	@echo "  make reset             Reinstall all npm packages and pods"
	@echo ""
	@echo "Aliases: make build-ios"
	@echo "Overrides: APP_ID=$(APP_ID) IOS_SCHEME=$(IOS_SCHEME) IOS_UDID=<simulator UDID> API_PORT=$(API_PORT)"
	@echo "Examples: make apk name=smqr-pay-v0.1.apk"
	@echo "          make api-sms to=0772123456 msg=\"Test from SMQR\""
	@echo "          make ios IOS_UDID=<simulator UDID>"

# ======================================================================
# Setup and dependencies
# ======================================================================

setup:
	./scripts/setup-mac.sh

deps: deps-api deps-mobile deps-web

# The API and packages/smqr are npm workspaces of the root; the app has its own lockfile.
deps-api:
	$(NPM) ci

deps-mobile:
	cd "$(MOBILE_DIR)" && $(NPM) ci

info:
	@echo "API directory:          $(API_DIR)"
	@echo "API env file:           $(API_ENV) $$(test -f "$(API_ENV)" && echo '(present)' || echo '(missing: run make setup)')"
	@echo "API URL:                $(API_URL)"
	@echo "Payment provider:       $(call env_value,PAYMENT_PROVIDER)"
	@echo "SMS provider:           $(call env_value,SMS_PROVIDER)"
	@echo "Mobile directory:       $(MOBILE_DIR)"
	@echo "Android application ID: $(APP_ID)"
	@echo "iOS workspace / scheme: $(IOS_WORKSPACE) / $(IOS_SCHEME)"
	@echo "iOS build destination:  $(IOS_DESTINATION)"
	@echo "CocoaPods command:      $(POD)"

# ======================================================================
# API
# ======================================================================

api-env:
	@test -f "$(API_ENV)" || { echo "$(API_ENV) not found. Run make setup, or copy $(API_DIR)/.env.example and fill it in"; exit 1; }

api-dev: api-env
	cd "$(API_DIR)" && $(NPX) tsx watch --env-file=.env src/server.ts

api-worker: api-env
	cd "$(API_DIR)" && $(NPX) tsx watch --env-file=.env src/worker.ts

# With PAYMENT_PROVIDER=fake the API runs jobs in-process and the separate worker refuses to start,
# so it is only added for a real provider. Its jobs include sign-in SMS: without it no code is sent.
dev: api-env
	@provider="$(call env_value,PAYMENT_PROVIDER)"; \
	if [ -z "$$provider" ] || [ "$$provider" = "fake" ]; then \
		echo "PAYMENT_PROVIDER=$${provider:-fake}: API with its in-process worker"; \
		$(MAKE) --no-print-directory api-dev; \
	else \
		echo "PAYMENT_PROVIDER=$$provider: API and worker (Ctrl-C stops both)"; \
		$(MAKE) --no-print-directory -j2 api-dev api-worker; \
	fi

api-build:
	$(NPM) run build

api-start: api-env
	@test -f "$(API_DIR)/dist/server.js" || { echo "No build found. Run make api-build first"; exit 1; }
	cd "$(API_DIR)" && node --env-file=.env dist/server.js

api-migrate: api-env
	cd "$(API_DIR)" && $(NPX) tsx --env-file=.env src/db/migrate.ts

api-seed: api-env
	cd "$(API_DIR)" && $(NPX) tsx --env-file=.env src/scripts/seed.ts

api-seed-demo: api-seed
	cd "$(API_DIR)" && $(NPX) tsx --env-file=.env src/scripts/seed-demo.ts

api-keygen:
	$(NPM) run keygen -w $(API_DIR)

# The tests drop and recreate the schema of their database, so they use smqr_test, never smqr.
# Default: DATABASE_URL from .env with the database name swapped. Override with TEST_DATABASE_URL=...
api-test: api-env
	@url="$${TEST_DATABASE_URL:-$(call env_value,DATABASE_URL)}"; \
	test -n "$$url" || { echo "DATABASE_URL missing from $(API_ENV)"; exit 1; }; \
	if [ -z "$$TEST_DATABASE_URL" ]; then url="$${url%/*}/smqr_test"; fi; \
	case "$$url" in */smqr) echo "Refusing to run tests against the main smqr database"; exit 1;; esac; \
	cd "$(API_DIR)" && TEST_DATABASE_URL="$$url" $(NPX) vitest run

api-test-unit:
	cd "$(API_DIR)" && $(NPX) vitest run test/egosms.test.ts test/marzpay.test.ts

api-typecheck:
	$(NPM) run typecheck

api-health:
	@curl -fsS "$(API_URL)/readyz" && echo "" || { echo "API not ready at $(API_URL). Is make dev running?"; exit 1; }

api-sms: api-env
	@test -n "$(to)" || { echo "Usage: make api-sms to=0772123456 [msg=\"text\"]"; exit 1; }
	cd "$(API_DIR)" && $(NPX) tsx --env-file=.env src/scripts/sms-test.ts "$(to)" $(if $(msg),"$(msg)")

api-clean:
	rm -rf "$(API_DIR)/dist" packages/smqr/dist

# ======================================================================
# Local services
# ======================================================================

services:
	brew services start postgresql@16
	brew services start redis

services-stop:
	brew services stop postgresql@16
	brew services stop redis

services-status:
	@brew services list | grep -E '^(Name|postgresql@16|redis) ' || true

docker-up:
	$(DOCKER_COMPOSE) up --build -d
	@echo "Stack is starting behind nginx on https://localhost. Logs: make docker-logs"

docker-down:
	$(DOCKER_COMPOSE) down

docker-logs:
	$(DOCKER_COMPOSE) logs -f api worker

docker-ps:
	$(DOCKER_COMPOSE) ps

# ======================================================================
# Mobile
# ======================================================================

check-android:
	@test -f "$(ANDROID_DIR)/gradlew" || { echo "Android Gradle wrapper not found in $(ANDROID_DIR)"; exit 1; }

check-ios:
	@test -f "$(IOS_DIR)/Podfile" || { echo "iOS Podfile not found in $(IOS_DIR)"; exit 1; }

check-ios-workspace: check-ios
	@test -d "$(IOS_DIR)/$(IOS_WORKSPACE)" || { echo "$(IOS_DIR)/$(IOS_WORKSPACE) not found. Run make pods"; exit 1; }

start:
	cd "$(MOBILE_DIR)" && $(NPM) start

start-clean:
	cd "$(MOBILE_DIR)" && $(NPM) start -- --reset-cache

# APP_ID selects which installed package the React Native CLI launches.
# To rename the package itself, change applicationId in apps/mobile/android/app/build.gradle.
android: check-android
	cd "$(MOBILE_DIR)" && $(NPM) run android -- --appId "$(APP_ID)"

# An explicit reinstall removes the app's local data (session, keys) on every connected device.
android-reinstall: check-android
	@set -eu; $(adb_devices); \
	for device in $$devices; do \
		echo "Removing $(APP_ID) from $$device"; \
		$(ADB) -s "$$device" uninstall "$(APP_ID)" >/dev/null 2>&1 || true; \
	done
	cd "$(MOBILE_DIR)" && $(NPM) run android -- --appId "$(APP_ID)"

# On a USB phone this makes the phone's localhost:8081 and localhost:$(API_PORT) reach this Mac.
# The debug app reaches the API at 10.0.2.2 on Android (emulator only), so on a real phone set
# DEV_API in apps/mobile/src/config.ts to http://localhost:$(API_PORT) or to your Mac's Wi-Fi IP.
reverse:
	@set -eu; $(adb_devices); \
	for device in $$devices; do \
		$(ADB) -s "$$device" reverse tcp:8081 tcp:8081; \
		$(ADB) -s "$$device" reverse tcp:$(API_PORT) tcp:$(API_PORT); \
		echo "$$device: Metro 8081 and API $(API_PORT) forwarded"; \
	done

$(PODS_MANIFEST): $(IOS_DIR)/Podfile $(MOBILE_DIR)/package-lock.json | check-ios
	cd "$(IOS_DIR)" && $(POD) install

pods: check-ios
	cd "$(IOS_DIR)" && $(POD) install

# React Native chooses an available simulator unless IOS_UDID is supplied.
ios: $(PODS_MANIFEST) check-ios-workspace
	cd "$(MOBILE_DIR)" && $(NPM) run ios -- --scheme "$(IOS_SCHEME)" $(if $(IOS_UDID),--udid "$(IOS_UDID)")

build-android: check-android
	$(ANDROID_GRADLE) :app:assembleDebug

apk: check-android
	$(ANDROID_GRADLE) :app:assembleRelease
	@test -f "$(RELEASE_APK)" || { echo "Release APK not found: $(RELEASE_APK)"; exit 1; }
	@if [ -n "$(name)" ]; then \
		cp "$(RELEASE_APK)" "$(dir $(RELEASE_APK))$(name)"; \
		echo "APK: $(dir $(RELEASE_APK))$(name)"; \
	else \
		echo "APK: $(RELEASE_APK)"; \
	fi

bundle: check-android
	$(ANDROID_GRADLE) :app:bundleRelease
	@test -f "$(RELEASE_AAB)" || { echo "Release AAB not found: $(RELEASE_AAB)"; exit 1; }
	@echo "AAB: $(RELEASE_AAB)"

# A generic simulator destination does not require a booted simulator.
ios-build: $(PODS_MANIFEST) check-ios-workspace
	cd "$(IOS_DIR)" && xcodebuild \
		-workspace "$(IOS_WORKSPACE)" \
		-scheme "$(IOS_SCHEME)" \
		-configuration Release \
		-destination "$(IOS_DESTINATION)" \
		CODE_SIGNING_ALLOWED=NO build

build-ios: ios-build

# adb install -r preserves app data when the installed signature is compatible.
install: apk
	@set -eu; $(adb_devices); \
	for device in $$devices; do \
		echo "Installing $(RELEASE_APK) on $$device"; \
		$(ADB) -s "$$device" install -r "$(RELEASE_APK)"; \
		path=$$($(ADB) -s "$$device" shell pm path "$(APP_ID)"); \
		if [ -z "$$path" ]; then echo "Package $(APP_ID) not found on $$device"; exit 1; fi; \
	done

install-debug: build-android
	@test -f "$(DEBUG_APK)" || { echo "Debug APK not found: $(DEBUG_APK)"; exit 1; }
	@set -eu; $(adb_devices); \
	for device in $$devices; do \
		echo "Installing $(DEBUG_APK) on $$device"; \
		$(ADB) -s "$$device" install -r "$(DEBUG_APK)"; \
		path=$$($(ADB) -s "$$device" shell pm path "$(APP_ID)"); \
		if [ -z "$$path" ]; then echo "Package $(APP_ID) not found on $$device"; exit 1; fi; \
	done

mobile-test:
	cd "$(MOBILE_DIR)" && $(NPM) test -- --runInBand --watchman=false --passWithNoTests

mobile-lint:
	cd "$(MOBILE_DIR)" && $(NPM) run lint

mobile-typecheck:
	cd "$(MOBILE_DIR)" && $(NPM) exec -- tsc --noEmit

mobile-check: mobile-typecheck mobile-lint mobile-test

clean-android: check-android
	$(ANDROID_GRADLE) clean
	rm -rf "$(ANDROID_DIR)/.cxx" "$(ANDROID_DIR)/app/.cxx"

clean-ios: check-ios
	@if [ -d "$(IOS_DIR)/$(IOS_WORKSPACE)" ]; then \
		cd "$(IOS_DIR)" && xcodebuild -workspace "$(IOS_WORKSPACE)" -scheme "$(IOS_SCHEME)" clean; \
	fi
	rm -rf "$(IOS_DIR)/build"

devices:
	@echo "Android devices:"
	@$(ADB) devices
	@echo "iOS simulators:"
	@xcrun simctl list devices available

# Sets the showcase flag, captures every scene from the booted simulator, restores the flag.
# Writes docs/screenshots/*.png (README) and website/public/screenshots/*.jpg (website).
screenshots:
	node "$(MOBILE_DIR)/scripts/capture-screenshots.mjs"

# ======================================================================
# Website
# ======================================================================

deps-web:
	cd "$(WEB_DIR)" && $(NPM) ci

web-dev:
	cd "$(WEB_DIR)" && $(NPM) run dev

web-build:
	cd "$(WEB_DIR)" && $(NPM) run build

web-preview: web-build
	cd "$(WEB_DIR)" && $(NPM) run preview

web-typecheck:
	cd "$(WEB_DIR)" && $(NPM) run typecheck

web-sync:
	cd "$(WEB_DIR)" && $(NPM) run sync-verifier

# ======================================================================
# Everything
# ======================================================================

typecheck: api-typecheck mobile-typecheck web-typecheck

lint: mobile-lint

test: api-test mobile-test

check: typecheck lint test

clean: api-clean clean-android clean-ios

# Keeps both package-lock.json files and Podfile.lock, so a reset stays reproducible.
reset:
	rm -rf node_modules "$(API_DIR)/node_modules" packages/smqr/node_modules "$(MOBILE_DIR)/node_modules" "$(WEB_DIR)/node_modules" \
		"$(ANDROID_DIR)/.cxx" "$(ANDROID_DIR)/app/.cxx" "$(ANDROID_DIR)/app/build" "$(ANDROID_DIR)/build" \
		"$(IOS_DIR)/Pods" "$(IOS_DIR)/build"
	$(NPM) ci
	cd "$(MOBILE_DIR)" && $(NPM) ci
	cd "$(WEB_DIR)" && $(NPM) ci
	cd "$(IOS_DIR)" && $(POD) install
