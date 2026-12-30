SHELL := /bin/bash
XCODE := xcodebuild -project Lisani.xcodeproj -scheme Lisani -derivedDataPath .build
APP := .build/Build/Products/Release/Lisani.app

.NOTPARALLEL:
.PHONY: check lint format test build security hooks sign

check: lint test build

lint:
	bash scripts/guard.sh
	xcrun swift-format lint --recursive --strict Sources Tests
	plutil -lint Resources/Info.plist Resources/Lisani.entitlements Lisani.xcodeproj/project.pbxproj

format:
	xcrun swift-format format --in-place --recursive Sources Tests

test:
	$(XCODE) -destination 'platform=macOS,arch=$(shell uname -m)' -configuration Debug -enableCodeCoverage YES test

build:
	$(XCODE) -destination 'generic/platform=macOS' -configuration Release ARCHS="arm64 x86_64" ONLY_ACTIVE_ARCH=NO build
	bash scripts/verify.sh "$(APP)"

security:
	bash scripts/security.sh

hooks:
	git config core.hooksPath .githooks

sign: build
	bash scripts/sign.sh "$(APP)"
