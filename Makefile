UUID := hidetitlebar@mrbjmy
EXT_DIR := $(UUID)
ZIP := $(EXT_DIR)/$(UUID).shell-extension.zip
INSTALL_DIR := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

.PHONY: all schemas pack check install dev enable disable uninstall

all: install

schemas:
	glib-compile-schemas --strict $(EXT_DIR)/schemas

pack: schemas
	python3 scripts/pack.py $(UUID)

check:
	python3 scripts/check.py

install: pack
	gnome-extensions install --force $(ZIP)

dev: schemas
	rm -rf $(INSTALL_DIR)
	mkdir -p $(dir $(INSTALL_DIR))
	ln -sfn $(CURDIR)/$(EXT_DIR) $(INSTALL_DIR)

enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

uninstall:
	rm -rf $(INSTALL_DIR)
