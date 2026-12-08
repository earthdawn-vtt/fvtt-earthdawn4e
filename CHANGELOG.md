# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- List each starting language skill once in the character creation wizard (#3980).

## [1.1.0] - 2026-12-06

### Added

- Activate CI check to ensure the changelog is updated with every Pull Request.

### Changed

- Improve performance of document lookups via ED-ID.

- Simplify ESLint configuration and update to the latest version

### Fixed

- Save changes to the active state of item effects directly from the effect list (#3969).

- Fix Step rolls and parenthesized dice formulas on Foundry 14.371 (#4041).

- Fix Earthdawn roll construction from parsed terms on Foundry 14.371 (#4041).

- Fix overflowing LP Tracking settings in smaller frames (#3976).^

- Fix spell selection, selected-spell previews, and learning multiple spells during circle advancement (#3978).

- Fix knack requirement and restriction fields failing to display and save their configured values (#4010).

- Initialize default world languages after localization so new worlds show translated language names instead of localization keys (#3982).

- Fix the extra zero in the chat step shown for journal roll links such as `@Roll(/s 10)` (#3984).

- Show each assigned skill ED-ID only once in the character creation wizard (#3980).

- Fix overflowing LP Tracking settings in smaller frames (#3976).

- Fix the manifest url so automatic updates in the Foundry VTT package manager work.

- Show the names instead of UUIDs in the advancement sections of the vocations.  (#1813).

### Removed

- Remove ESLint workflow from Gulp to use the modern ESLint CLI

## [1.0.0] - 2026-08-20

_First release._

## [0.2.0] - 2026-03-20

## [0.1.0] - 2026-01-08

Beta; nothing to add yet.
