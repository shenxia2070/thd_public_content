(function () {
    "use strict";

    var playerId = Game.GetLocalPlayerID();
    var key = "mid_omg_" + playerId;
    var root = $.GetContextPanel();
    var mode = $("#MidOmgMode");
    var reopen = $("#MidOmgReopen");
    var draft = $("#MidOmgDraft");
    var granted = $("#MidOmgGranted");
    var collapsed = false;
    var botSettingsOpen = false;
    var state = {};
    var extraButtons = [];
    var hudCollapsed = false;
    var quickCast = { basic: false, ultimate: false };
    var categories = ["hero", "basic", "ultimate"];
    var titles = { hero: "少女", basic: "普通技能", ultimate: "终极技能" };
    var cards = {};
    var keybinds = {};
    var skillSettings = {};
    var settingsRestored = false;
    var keyCommands = {};
    var keyCommandPrefix = "+thd_mid_omg_" + Date.now() + "_";
    var nativePregame;
    var hiddenNative = {};
    // Target only engine panels from the pregame layout and leave navigation, chat and addon UI live.
    var nativeStrategyPanels = [
        "PreGameBackgroundImage", "PregameBGStatic", "PregameBG", "NemesticeBG",
        "ConnectionFailed", "HeroPickScreen", "StrategyScreen", "PlayerDraftScreen",
        "TeamPicker", "HeroPickViewStrategy", "BacktoHeroGrid", "HeaderCaptainsMode", "Header",
        "ConnectingLabelContainer", "SpectateHeroSelection", "AbilityDraft",
        "PreMinimapContainer", "SetPreviewControls", "FriendsAndFoes", "HeroPickTeamComposition",
        "BattlePassContainer", "PlusChallengeContainer", "RandomConfirm", "DebugInfoBlock"
    ];

    function updateNativeStrategy() {
        if (!root.IsValid() || ["ban", "pick", "reveal"].indexOf(state.phase) < 0 || Number(state.enabled) !== 1 || !state.board
            || !Game.GameStateIsBefore(DOTA_GameState.DOTA_GAMERULES_STATE_TEAM_SHOWCASE)) {
            Object.keys(hiddenNative).forEach(function (id) {
                var previous = hiddenNative[id];
                if (previous.panel.IsValid()) previous.panel.visible = previous.visible;
            });
            hiddenNative = {};
            return;
        }

        if (!nativePregame || !nativePregame.IsValid()) {
            var top = root;
            while (top.GetParent()) top = top.GetParent();
            var pick = top.FindChildTraverse("HeroPickScreen");
            var screens = pick && pick.GetParent();
            var contents = screens && screens.GetParent();
            nativePregame = contents && contents.GetParent();
        }
        if (!nativePregame) return;

        nativeStrategyPanels.forEach(function (id) {
            var previous = hiddenNative[id];
            if (!previous || !previous.panel.IsValid()) {
                var panel = nativePregame.FindChildTraverse(id);
                if (!panel) return;

                previous = { panel: panel, visible: panel.visible };
                hiddenNative[id] = previous;
            }
            if (previous.panel.visible) previous.panel.visible = false;
        });
    }

    function show(panel, visible) {
        panel.SetHasClass("Hidden", !visible);
    }

    function makeIcon(parent, name, activate) {
        var icon = createAbilityIcon(parent, activate);
        icon.name = name;
        icon.image.abilityname = name;
        return icon.button;
    }

    function createAbilityIcon(parent, activate) {
        var button = $.CreatePanel("Button", parent, "");
        button.AddClass("MidOmgIconButton");
        var image = $.CreatePanel("DOTAAbilityImage", button, "");
        image.hittest = false;
        var icon = { button: button, image: image };
        button.SetPanelEvent("onactivate", activate);
        button.SetPanelEvent("onmouseover", function () {
            $.DispatchEvent("DOTAShowAbilityTooltip", button, icon.name);
        });
        button.SetPanelEvent("onmouseout", function () {
            $.DispatchEvent("DOTAHideAbilityTooltip", button);
        });
        return icon;
    }

    function label(parent, text, className) {
        var item = $.CreatePanel("Label", parent, "");
        item.text = text;
        if (className) item.AddClass(className);
        return item;
    }

    function heroIcon(parent, name, activate) {
        var button = $.CreatePanel("Button", parent, "");
        button.AddClass("MidOmgIconButton");
        button.AddClass("MidOmgHeroButton");
        var image = $.CreatePanel("Image", button, "");
        image.SetImage("file://{images}/heroes/thd2_" + name + ".png");
        image.SetScaling("stretch-to-fit-preserve-aspect");
        image.hittest = false;
        button.SetPanelEvent("onactivate", activate);
        button.SetPanelEvent("onmouseover", function () {
            $.DispatchEvent("DOTAShowTextTooltip", button, $.Localize("#" + name));
        });
        button.SetPanelEvent("onmouseout", function () { $.DispatchEvent("DOTAHideTextTooltip", button); });
        return button;
    }

    function sendDraft(action, category, index, target) {
        GameEvents.SendCustomGameEventToServer("thd_mid_omg_draft", {
            action: action, category: category || "", index: Number(index) || 0, target: Number(target) || 0
        });
    }

    function addPanel(type, parent, className) {
        var panel = $.CreatePanel(type, parent, "");
        panel.AddClass(className);
        return panel;
    }

    function playerInfo(pid) {
        return pid === undefined ? null : Game.GetPlayerInfo(Number(pid));
    }

    function playerName(pid) {
        var info = playerInfo(pid);
        return info ? info.player_name : (pid === undefined ? "空席位" : "玩家 " + pid);
    }

    function steamId(pid) {
        var info = playerInfo(pid);
        return info && info.player_steamid && String(info.player_steamid) !== "0" ? String(info.player_steamid) : "";
    }

    function addAvatar(parent, id, className) {
        var avatar = addPanel("DOTAAvatarImage", parent, className);
        avatar.steamid = id;
        avatar.hittest = false;
        return avatar;
    }

    function createIdentity(parent, opposing) {
        var row = addPanel("Panel", parent, "MidOmgIdentity");
        row.SetHasClass("Opposing", opposing);
        var connection = label(row, "", "MidOmgSeatConnection");
        connection.hittest = false;
        show(connection, false);
        return { row: row, connection: connection, name: label(row, "", "MidOmgPlayerName") };
    }

    function updateIdentity(view, member) {
        var pid = member ? member.player : undefined;
        var name = playerName(pid);
        if (view.name.text !== name) view.name.text = name;
        var connection = member && member.connection;
        var reconnecting = connection === "reconnecting";
        var disconnected = connection === "disconnected";
        view.connection.text = reconnecting ? "正在重连" : disconnected ? "已掉线" : "";
        view.connection.SetHasClass("Reconnecting", reconnecting);
        show(view.connection, reconnecting || disconnected);
        var id = steamId(pid);
        if (view.steamid === id) return;
        view.steamid = id;
        if (id) {
            if (!view.avatar) {
                view.avatar = addAvatar(view.row, id, "MidOmgSeatAvatar");
                view.row.MoveChildBefore(view.avatar, view.connection);
            } else {
                view.avatar.steamid = id;
            }
        } else if (view.avatar) {
            view.avatar.DeleteAsync(0);
            view.avatar = null;
        }
    }

    function createPreview(parent, opposing) {
        var row = addPanel("Panel", parent, "MidOmgPreview");
        row.SetHasClass("Opposing", opposing);
        var portrait = addPanel("Panel", row, "MidOmgPortrait");
        var detail = addPanel("Panel", row, "MidOmgPreviewDetail");
        var name = label(detail, "—", "MidOmgPreviewName");
        var skills = addPanel("Panel", detail, "MidOmgOptions");
        var slots = {};
        ["basic", "ultimate"].forEach(function (category) {
            slots[category] = { placeholder: addPanel("Panel", skills, "MidOmgSkillPlaceholder") };
        });
        return { row: row, portrait: portrait, name: name, skills: skills, slots: slots };
    }

    function updatePreview(view, selection) {
        var data = selection || {};
        if (view.hero !== data.hero) {
            view.hero = data.hero;
            if (data.hero) {
                if (!view.movie) {
                    view.movie = addPanel("DOTAHeroMovie", view.portrait, "MidOmgHeroMovie");
                    view.movie.hittest = false;
                }
                view.movie.heroname = data.hero;
            }
            if (view.movie) show(view.movie, !!data.hero);
            view.name.text = data.hero ? $.Localize("#" + data.hero) : "—";
        }

        ["basic", "ultimate"].forEach(function (category) {
            var slot = view.slots[category];
            var name = data[category];
            if (slot.shown === name) return;
            slot.shown = name;
            if (name) {
                if (!slot.icon) {
                    slot.icon = createAbilityIcon(view.skills, function () {});
                    view.skills.MoveChildBefore(slot.icon.button, slot.placeholder);
                }
                if (slot.icon.name !== name) {
                    slot.icon.name = name;
                    slot.icon.image.abilityname = name;
                }
            }
            if (slot.icon) show(slot.icon.button, !!name);
            show(slot.placeholder, !name);
        });
    }

    function updateVoters(option, voters) {
        var suggested = voters.length > 0;
        if (option.suggested !== suggested) {
            option.suggested = suggested;
            option.panel.SetHasClass("Suggested", suggested);
        }
        if (!suggested && !option.markers) return;
        if (voters.length && !option.markers) {
            option.markers = addPanel("Panel", option.panel, "MidOmgVoters");
            option.markers.hittest = false;
        }
        Object.keys(option.voters).forEach(function (pid) {
            if (voters.indexOf(pid) >= 0) return;
            option.voters[pid].panel.DeleteAsync(0);
            delete option.voters[pid];
        });
        voters.forEach(function (pid) {
            var id = steamId(pid);
            var marker = option.voters[pid];
            if (!id) {
                if (marker) {
                    marker.panel.DeleteAsync(0);
                    delete option.voters[pid];
                }
            } else if (!marker) {
                option.voters[pid] = { id: id, panel: addAvatar(option.markers, id, "MidOmgSuggestAvatar") };
            } else if (marker.id !== id) {
                marker.id = id;
                marker.panel.steamid = id;
            }
        });
    }

    function createOption(row, category, index, name) {
        var option = { name: name, voters: {} };
        var activate = function () {
            if (option.action) sendDraft(option.action, category, index, option.target);
        };
        option.panel = category === "hero" ? heroIcon(row, name, activate) : makeIcon(row, name, activate);
        option.status = label(option.panel, "", "MidOmgCandidateStatus");
        option.status.hittest = false;
        show(option.status, false);
        return option;
    }

    function updateCandidates(entry, column, own) {
        var ally = column.ally || {};
        var action = own ? "select" : state.slot !== undefined && ally.incoming !== undefined ? "suggest" : null;
        var selecting = state.phase === "pick";
        categories.forEach(function (category) {
            var grid = entry.grids[category];
            var values = (column.options || {})[category] || {};
            var hints = (ally.suggestions || {})[category] || {};
            var votersByName = {};
            Object.keys(hints).forEach(function (pid) {
                var name = hints[pid];
                if (!votersByName[name]) votersByName[name] = [];
                votersByName[name].push(pid);
            });

            Object.keys(grid.options).forEach(function (index) {
                var option = grid.options[index];
                if (option.name === values[index]) return;
                option.action = null;
                option.panel.DeleteAsync(0);
                delete grid.options[index];
            });
            var indices = Object.keys(values).sort(function (a, b) { return Number(a) - Number(b); });
            indices.forEach(function (index, position) {
                var name = values[index];
                var option = grid.options[index];
                if (!option) {
                    option = grid.options[index] = createOption(grid.row, category, index, name);
                    for (var i = position + 1; i < indices.length; i++) {
                        var following = grid.options[indices[i]];
                        if (!following) continue;
                        grid.row.MoveChildBefore(option.panel, following.panel);
                        break;
                    }
                }
                var chosen = (ally.selection || {})[category] === name;
                var taken = (state.taken || {})[name];
                var bannedByOpponent = selecting && (column.blocked || {})[category] === name;
                var pickedByOther = selecting && category === "hero"
                    && taken !== undefined && Number(taken) !== Number(ally.player);
                var blocked = bannedByOpponent || pickedByOther;
                option.action = blocked ? null : action;
                option.target = ally.player;
                var selected = chosen && selecting;
                var dimmed = blocked || (chosen && !selecting);
                var status = bannedByOpponent ? "对手禁用" : pickedByOther ? "已被选走" : dimmed ? "已禁对手" : "";
                if (option.status.text !== status) {
                    option.status.text = status;
                    show(option.status, status !== "");
                }
                if (option.selected !== selected) {
                    option.selected = selected;
                    option.panel.SetHasClass("Selected", selected);
                }
                if (option.dimmed !== dimmed) {
                    option.dimmed = dimmed;
                    option.panel.SetHasClass("Blocked", dimmed);
                }
                updateVoters(option, votersByName[name] || []);
            });
        });
    }


    function swapButton(parent, text, target) {
        var button = addPanel("Button", parent, "MidOmgSwapButton");
        label(button, text);
        button.SetPanelEvent("onactivate", function () { sendDraft("swap", "", 0, target); });
    }

    function swapControls(card, member) {
        if (state.slot === undefined || member.outgoing === undefined) return;
        var text = "交换席位";
        if (Number(member.incoming) === 1) text = "同意交换";
        else if (Number(member.outgoing) === 1) text = "取消交换";
        swapButton(card, text, member.player);
    }

    function createCard(board) {
        var panel = addPanel("Panel", board, "MidOmgSeat");
        var ally = createIdentity(panel, false);
        var preview = createPreview(panel, false);
        var candidates = addPanel("Panel", panel, "MidOmgDraftStack");
        var grids = {};
        categories.forEach(function (category) {
            label(candidates, titles[category], "MidOmgGridTitle");
            grids[category] = { row: addPanel("Panel", candidates, "MidOmgGrid"), options: {} };
        });
        return {
            panel: panel, ally: ally, preview: preview, candidates: candidates, grids: grids,
            enemy: createIdentity(panel, true), enemyPreview: createPreview(panel, true),
            swaps: addPanel("Panel", panel, "MidOmgDraftStack")
        };
    }

    function renderDraft() {
        var board = $("#MidOmgBoard");
        var reveal = state.phase === "reveal";
        $("#MidOmgDraftTitle").text = reveal ? "决策时间" : state.phase === "ban" ? "BAN人时间" : "选人时间";
        $("#MidOmgDraftHint").text = reveal || state.slot === undefined ? ""
            : state.phase === "ban" ? "每类可禁用一项。禁用仅对对位对手生效。点击队友候选可提出建议。"
                : "各选一项。灰色候选会标注禁用或已选原因。点击队友候选可提出建议。";
        var indices = Object.keys(state.board).sort(function (a, b) { return Number(a) - Number(b); });
        Object.keys(cards).forEach(function (key) {
            if (indices.indexOf(key) >= 0) return;
            cards[key].panel.DeleteAsync(0);
            delete cards[key];
        });
        indices.forEach(function (key) {
            var column = state.board[key];
            var own = state.slot !== undefined && Number(state.slot) === Number(key);
            var entry = cards[key] || (cards[key] = createCard(board));
            entry.panel.SetHasClass("Local", own);
            entry.panel.SetHasClass("Reveal", reveal);
            updateIdentity(entry.ally, column.ally);
            updatePreview(entry.preview, column.ally && column.ally.selection);
            updateIdentity(entry.enemy, column.enemy);
            show(entry.candidates, !reveal);
            show(entry.enemyPreview.row, reveal);
            if (reveal) updatePreview(entry.enemyPreview, column.enemy && column.enemy.selection);
            else updateCandidates(entry, column, own);
            var member = column.ally || {};
            var swapSignature = JSON.stringify([state.slot, member.player, member.incoming, member.outgoing]);
            if (entry.swapSignature !== swapSignature) {
                entry.swapSignature = swapSignature;
                entry.swaps.RemoveAndDeleteChildren();
                swapControls(entry.swaps, member);
            }
        });
    }

    function cast(category, byKey) {
        var ability = (state.granted || {})[category];
        var hero = Players.GetPlayerHeroEntityIndex(playerId);
        var entity = ability && Number(ability.entity);
        if (state.phase !== "locked" || !entity || hero <= 0 || Abilities.GetLevel(entity) < 1) return;

        if (!byKey || !quickCast[category]) {
            Abilities.ExecuteAbility(entity, hero, false);
            return;
        }

        var flags = DOTA_ABILITY_BEHAVIOR;
        var behavior = Abilities.GetBehavior(entity);
        if (behavior & (flags.DOTA_ABILITY_BEHAVIOR_NO_TARGET | flags.DOTA_ABILITY_BEHAVIOR_TOGGLE)) {
            Abilities.ExecuteAbility(entity, hero, false);
            return;
        }

        var cursor = GameUI.GetCursorPosition();
        var order = {
            UnitIndex: hero,
            OrderIssuer: PlayerOrderIssuer_t.DOTA_ORDER_ISSUER_PASSED_UNIT_ONLY,
            AbilityIndex: entity,
            QueueBehavior: OrderQueueBehavior_t.DOTA_ORDER_QUEUE_NEVER,
            ShowEffects: false
        };
        if (behavior & flags.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET) {
            var hit = (GameUI.FindScreenEntities(cursor) || []).find(function (candidate) {
                return candidate.accurateCollision && candidate.entityIndex > 0;
            });
            if (hit) {
                order.OrderType = dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET;
                order.TargetIndex = hit.entityIndex;
                Game.PrepareUnitOrders(order);
                return;
            }
        }
        if (behavior & flags.DOTA_ABILITY_BEHAVIOR_POINT) {
            var position = GameUI.GetScreenWorldPosition(cursor);
            if (!position) return;
            order.OrderType = dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION;
            order.Position = position;
            Game.PrepareUnitOrders(order);
        }
    }

    function showGranted() {
        var available = extraButtons.length > 0;
        show(granted, available && !hudCollapsed);
        show($("#MidOmgExpand"), available && hudCollapsed);
    }

    function renderQuickButton(category, button) {
        var enabled = quickCast[category];
        button.SetHasClass("Selected", enabled);
        button.GetChild(0).text = enabled ? "快速施法：开" : "快速施法：关";
    }

    function setKey(category, next) {
        var previous = keybinds[category];
        if (next !== previous) {
            if (previous) Game.CreateCustomKeyBind(previous, "");
            keybinds[category] = next;
            if (next) {
                if (!keyCommands[next]) {
                    var command = keyCommandPrefix + next.toLowerCase();
                    Game.AddCommand(command, function () {
                        if (!root.IsValid()) return;
                        if (keybinds.basic === next) cast("basic", true);
                        if (keybinds.ultimate === next) cast("ultimate", true);
                    }, "", 1);
                    Game.AddCommand("-" + command.slice(1), function () {}, "", 1);
                    keyCommands[next] = command;
                }
                Game.CreateCustomKeyBind(next, keyCommands[next]);
            }
        }
        skillSettings[category].display.text = next || "键位";
    }

    function saveHudSettings() {
        GameEvents.SendCustomGameEventToServer("thd_mid_omg_hud", {
            basic: keybinds.basic || "",
            ultimate: keybinds.ultimate || "",
            basicQuick: quickCast.basic ? 1 : 0,
            ultimateQuick: quickCast.ultimate ? 1 : 0,
            open: keysPanel.BHasClass("Hidden") ? 0 : 1
        });
    }

    function submitKey(category, entry) {
        var next = entry.text.trim().toUpperCase();
        var other = category === "basic" ? "ultimate" : "basic";
        var status = $("#MidOmgKeyStatus");
        if ((next && !/^[A-Z0-9]$/.test(next)) || (next && keybinds[other] === next)) {
            status.text = "请使用未分配给另一个额外技能的字母或数字。";
            return;
        }
        setKey(category, next);
        status.text = next ? "已绑定 " + next : "已取消绑定";
        saveHudSettings();
    }

    function receiveState(value) {
        if (!root.IsValid()) return;
        state = value || {};
        if (state.phase === "locked" && !settingsRestored) {
            settingsRestored = true;
            var saved = state.hud || {};
            ["basic", "ultimate"].forEach(function (category) {
                setKey(category, saved[category] || "");
                quickCast[category] = Number(saved[category + "Quick"]) === 1;
                renderQuickButton(category, skillSettings[category].quickButton);
            });
            keysPanel.SetHasClass("Hidden", Number(saved.open) !== 1);
        }
        render();
    }

    function renderGranted() {
        var icons = $("#MidOmgGrantedIcons");
        icons.RemoveAndDeleteChildren();
        extraButtons = [];
        ["basic", "ultimate"].forEach(function (category) {
            var ability = (state.granted || {})[category];
            if (!ability) return;

            var entity = Number(ability.entity);
            var button = makeIcon(icons, ability.name, function () { cast(category); });
            var text = $.CreatePanel("Label", button, "");
            text.AddClass("MidOmgAbilityStatus");
            text.hittest = false;
            extraButtons.push({ button: button, status: text, entity: entity, category: category, level: category === "basic" ? 1 : 5 });
        });
        showGranted();
    }

    function updateButtons() {
        updateNativeStrategy();
        if (!root.IsValid()) return;
        var seconds = state.deadline > 0 ? Math.max(0, Math.ceil(state.deadline - Game.GetGameTime())) : null;
        $("#MidOmgClock").text = seconds === null ? "" : seconds + " 秒";
        extraButtons.forEach(function (extra) {
            var unlearned = Abilities.GetLevel(extra.entity) < 1;
            var cooldown = Math.ceil(Abilities.GetCooldownTimeRemaining(extra.entity));
            extra.button.SetHasClass("Unlearned", unlearned);
            extra.status.text = unlearned ? "Lv." + extra.level : (cooldown > 0 ? String(cooldown) : (keybinds[extra.category] || ""));
        });
        $.Schedule(0.25, updateButtons);
    }

    function canChooseMode() {
        return state.phase === "setup" && Number(state.host) === 1;
    }

    function renderBotRow(side, count, capacity) {
        var prefix = "#MidOmgBot" + side;
        $(prefix + "Count").text = count + " / " + capacity;
        $(prefix + "Minus").enabled = count > 0;
        $(prefix + "Plus").enabled = count < capacity;
    }

    function render() {
        updateNativeStrategy();
        var setup = state.phase === "setup";
        var canChoose = canChooseMode();
        var omgEnabled = Number(state.enabled) === 1;
        var canAdjustBots = canChoose && !omgEnabled && state.radiantBotLimit !== undefined;
        if (!canAdjustBots) botSettingsOpen = false;
        show(mode, setup && !botSettingsOpen && (!canChoose || !collapsed));
        show($("#MidOmgBotSettings"), botSettingsOpen);
        show(reopen, canChoose && collapsed);
        reopen.enabled = canChoose;
        $("#MidOmgClose").enabled = canChoose;
        var normalButton = $("#MidOmgNormal");
        var omgButton = $("#MidOmgEnabled");
        normalButton.enabled = canChoose;
        normalButton.SetHasClass("Selected", !omgEnabled);
        omgButton.enabled = canChoose;
        var developerMode = Number(state.developerMode) === 1;
        omgButton.SetHasClass("Selected", omgEnabled && !developerMode);
        var developerButton = $("#MidOmgDeveloper");
        show(developerButton, setup && Number(state.showDeveloper) === 1);
        developerButton.enabled = canChoose && Number(state.canDevelop) === 1;
        developerButton.SetHasClass("Selected", developerMode);
        var normalBot = $("#MidOmgNormalBot");
        show(normalBot, setup && !omgEnabled);
        normalBot.enabled = canAdjustBots;
        var radiantBots = Number(state.radiantBots) || 0;
        var direBots = Number(state.direBots) || 0;
        normalBot.SetHasClass("Selected", radiantBots + direBots > 0);
        normalBot.GetChild(0).text = "人机设置（天辉 " + radiantBots + " · 夜魇 " + direBots + "）";
        if (botSettingsOpen) {
            renderBotRow("Radiant", radiantBots, Number(state.radiantBotLimit));
            renderBotRow("Dire", direBots, Number(state.direBotLimit));
        }
        var nativeButton = $("#MidOmgNativeSkills");
        var nativeSkills = Number(state.nativeSkills) === 1;
        show(nativeButton, setup && omgEnabled);
        nativeButton.enabled = canChoose && omgEnabled;
        nativeButton.SetHasClass("Selected", nativeSkills);
        nativeButton.GetChild(0).text = nativeSkills ? "DOTA2 原生技能乱入：开" : "DOTA2 原生技能乱入：关";

        var canDraft = ["ban", "pick", "reveal"].indexOf(state.phase) >= 0 && state.board;
        show(draft, !!canDraft);
        if (canDraft) renderDraft();
        else if (Object.keys(cards).length) {
            $("#MidOmgBoard").RemoveAndDeleteChildren();
            cards = {};
        }
        if (state.phase === "locked" || extraButtons.length) renderGranted();
    }

    function sendMode(selection) {
        if (!canChooseMode()) return;
        GameEvents.SendCustomGameEventToServer("thd_mid_omg_mode", { mode: selection });
    }

    $("#MidOmgNormal").SetPanelEvent("onactivate", function () { sendMode("normal"); });
    $("#MidOmgEnabled").SetPanelEvent("onactivate", function () { sendMode("omg"); });
    $("#MidOmgDeveloper").SetPanelEvent("onactivate", function () { sendMode("developer"); });
    $("#MidOmgNormalBot").SetPanelEvent("onactivate", function () {
        if (!canChooseMode() || Number(state.enabled) !== 0 || state.radiantBotLimit === undefined) return;
        botSettingsOpen = true;
        render();
    });
    $("#MidOmgBotBack").SetPanelEvent("onactivate", function () {
        botSettingsOpen = false;
        render();
    });
    [["Radiant", 2], ["Dire", 3]].forEach(function (team) {
        [["Minus", -1], ["Plus", 1]].forEach(function (step) {
            $("#MidOmgBot" + team[0] + step[0]).SetPanelEvent("onactivate", function () {
                if (!botSettingsOpen || !canChooseMode() || Number(state.enabled) !== 0) return;
                GameEvents.SendCustomGameEventToServer("thd_mid_omg_mode", {
                    mode: "normalBotAdjust", team: team[1], delta: step[1]
                });
            });
        });
    });
    $("#MidOmgNativeSkills").SetPanelEvent("onactivate", function () { sendMode("nativeSkills"); });
    $("#MidOmgClose").SetPanelEvent("onactivate", function () {
        if (!canChooseMode()) return;
        collapsed = true;
        render();
    });
    reopen.SetPanelEvent("onactivate", function () {
        if (!canChooseMode()) return;
        collapsed = false;
        render();
    });

    var keysPanel = $("#MidOmgKeys");
    $("#MidOmgMinimize").SetPanelEvent("onactivate", function () {
        hudCollapsed = true;
        showGranted();
    });
    $("#MidOmgExpand").SetPanelEvent("onactivate", function () {
        hudCollapsed = false;
        showGranted();
    });
    $("#MidOmgKeyToggle").SetPanelEvent("onactivate", function () {
        keysPanel.ToggleClass("Hidden");
        saveHudSettings();
    });
    ["basic", "ultimate"].forEach(function (category) {
        var prefix = category === "basic" ? "#MidOmgBasic" : "#MidOmgUltimate";
        var entry = $(prefix + "Key");
        var display = $(prefix + "KeyDisplay");
        var quickButton = $(prefix + "Quick");
        skillSettings[category] = { display: display, quickButton: quickButton };
        entry.SetPanelEvent("onfocus", function () {
            entry.text = "";
            show(display, false);
        });
        entry.SetPanelEvent("onblur", function () {
            entry.text = "";
            show(display, true);
        });
        entry.SetPanelEvent("oninputsubmit", function () { submitKey(category, entry); });
        renderQuickButton(category, quickButton);
        quickButton.SetPanelEvent("onactivate", function () {
            quickCast[category] = !quickCast[category];
            renderQuickButton(category, quickButton);
            saveHudSettings();
        });
    });

    CustomNetTables.SubscribeNetTableListener("react_table", function (_, changed, value) {
        if (changed === key) receiveState(value);
    });
    receiveState(CustomNetTables.GetTableValue("react_table", key));
    updateButtons();
}());
