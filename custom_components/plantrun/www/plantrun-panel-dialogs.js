import { companionIndex, plantAvatar } from "./plantrun-panel-daily.js?v=0.10.0";
import { icon, buddy } from "./plantrun-panel-art.js?v=0.10.0";
import {
  ENTRY_TYPES, growthAt, growthArt, bindingIssue, isArchived, currentStage, stageLabel,
  imageSource, METRICS, entityIdFor, formatDate, runStart, journalKind,
  bindingsFor,
  cultivarName,
  dateTimeLocal,
  escapeHtml,
  plantName,
  runName,
} from "./plantrun-panel-domain.js?v=0.10.0";

const e = escapeHtml;

export function createPanelDialogMethods() {
  return {
    _renderDialogs() {
      return [
        this._renderCreateDialog(),
        this._renderJournalDrawer(),
        this._renderStageDialog(),
        this._renderPlanDialog(),
        this._renderPlantDialog(),
        this._renderBindingDialog(),
        this._renderArchiveDialog(),
        this._renderDeleteRunDialog(),
        this._renderDeleteJournalDialog(),
      ].join("");
    },

    _dialogClose(label = "Dialog schließen") {
      return `<button class="icon-button" data-action="close-dialog" type="button" aria-label="${e(label)}">${icon("mdi:close")}</button>`;
    },

    _renderCreateDialog() {
      if (!this._createOpen) return "";
      const step = this._createStep;
      const labels = ["Pflanze","Start","Vorschau"];
      return `<div class="dialog-layer" data-part-key="create-layer"><button class="modal-backdrop" data-action="close-dialog" type="button" aria-label="Anlegen schließen"></button>
        <section class="modal create-modal" role="dialog" aria-modal="true" aria-labelledby="create-title">
          <header><h2 id="create-title">Neue Pflanze</h2>
            <ol class="journey">${labels.map((label,i)=>`<li ${step===i+1 ? 'aria-current="step"' : ""} class="${step>i+1 ? "past" : ""}"><b>${step>i+1 ? icon("check") : i+1}</b><span>${label}</span></li>`).join("")}</ol>
            ${this._dialogClose()}
          </header>
          <div class="create-body" data-part-key="create-${step}">${step === 1 ? this._renderCreateIdentity() : step === 2 ? this._renderCreatePlan() : this._renderCreateReview()}</div>
          <footer data-part-key="create-footer"><button class="quiet" data-action="${step === 1 ? "close-dialog" : "create-back"}" type="button">${step===1 ? "Abbrechen" : "Zurück"}</button>
            ${this._dialogError ? `<p class="dialog-error" role="alert">${e(this._dialogError)}</p>` : `<span>Schritt ${step} von 3</span>`}
            <button class="primary" data-part-key="create-primary" data-action="${step === 3 ? "submit-create" : "create-next"}" type="button" ${this._busy ? "disabled" : ""}>${step === 3 ? "Pflanze anlegen" : "Weiter"} ${icon(step===3?"sprig":"arrow")}</button>
          </footer>
        </section></div>`;
    },

    _pickFriend(draft, action, growth) {
      const names = this._look === "island" ? ["Orange","Blau","Gelb","Rosa"] : ["Knolle","Blümchen","Pilz","Kaktus"];
      return `<div class="choose-friends">${names.map((name,i)=>`<button type="button" data-action="${action}" data-index="${i}" aria-label="Begleiter ${name}" aria-pressed="${draft.companion===i}">
          ${buddy(i,growth)}<span>${name}</span></button>`).join("")}</div>`;
    },

    _renderCreateIdentity() {
      const draft = this._createDraft;
      return `<section class="create-step identity-step">
        <h3>Wer zieht bei dir ein?</h3>
        ${this._pickFriend(draft,"create-buddy","leaves")}
        <div class="intro-fields">
          <ui-field><ui-field-label>Wie heißt deine Pflanze?</ui-field-label>
            <ui-input><input data-create-field="plant_name" aria-label="Pflanzenname" value="${e(draft.plant_name)}" placeholder="z. B. Mila" autocomplete="off"></ui-input>
          </ui-field>
          <details class="extras" data-part-key="strain-search"><summary>${icon("inspect")} Strain und Breeder ${draft.strain ? `· ${e(draft.strain)}` : ""}</summary>
            <p>Ein Name oder Strain genügt. Mit beiden Suchfeldern kannst du in SeedFinder suchen.</p>
        <div class="search-row"><label class="field"><span>Strain</span><input data-create-field="strain" data-cultivar-search value="${e(draft.strain)}" placeholder="Zum Beispiel Tangerine Dream Auto" autocomplete="off" /></label><label class="field"><span>Breeder <small>für Suche</small></span><input data-create-field="breeder" value="${e(draft.breeder)}" placeholder="Breeder" autocomplete="off" /></label></div>
        ${this._cultivarSearching ? `<p class="search-state">SeedFinder wird durchsucht …</p>` : ""}
        ${this._cultivarResults.length ? `<div class="cultivar-search-results">${this._cultivarResults.map((item, index) => `<button class="${this._cultivarPreview === item ? "selected" : ""}" data-action="preview-cultivar" data-index="${index}" type="button" aria-pressed="${this._cultivarPreview === item}"><span><strong>${e(item.name || item.strain)}</strong><small>${e(item.breeder || draft.breeder || "Breeder nicht angegeben")}</small></span>${icon("mdi:arrow-right")}</button>`).join("")}</div>` : draft.strain.length >= 2 && draft.breeder.length >= 2 && !this._cultivarSearching ? `<p class="search-state">Keine passenden Daten. <button data-action="manual-cultivar" type="button">Manuell fortfahren</button></p>` : ""}
        ${this._cultivarPreview ? this._renderCultivarPreview() : ""}
          <label class="field">Spitzname · optional<input data-create-field="nickname" value="${e(draft.nickname)}" autocomplete="off"></label>
          </details>
          ${draft.previousSummary ? `<p>Aus dem letzten Lauf · ${e(draft.previousSummary)}</p>` : ""}
        </div>
      </section>`;
    },

    _renderCultivarPreview() {
      const item = this._cultivarPreview;
      const duration = item?.duration || {};
      const minimum = duration.min_days ?? duration.minimum_days ?? item?.min_days;
      const maximum = duration.max_days ?? duration.maximum_days ?? item?.max_days;
      const timing = minimum || maximum ? `${minimum ?? maximum}${maximum && maximum !== minimum ? ` bis ${maximum}` : ""} Tage` : "Nicht angegeben";
      const meaning = duration.meaning || item?.meaning || "Nicht angegeben";
      const startEvent = duration.start_event || item?.start_event || "Nicht angegeben";
      const source = duration.source || item?.detail_url || item?.source || "SeedFinder";
      const original = duration.original_text || item?.original_text || item?.original_wording || "";
      const imported = this._createDraft.selected_cultivar === item;
      return `<article class="cultivar-preview"><span class="overline">Vorschau der Quelle</span><strong>${e(item?.name || item?.strain || "Unbekannter Strain")}</strong><dl><div><dt>Breeder</dt><dd>${e(item?.breeder || "Nicht angegeben")}</dd></div><div><dt>Zeitangabe</dt><dd>${e(timing)}</dd></div><div><dt>Bedeutung</dt><dd>${e(meaning)}</dd></div><div><dt>Start-Ereignis</dt><dd>${e(startEvent)}</dd></div><div><dt>Quelle</dt><dd>${e(source)}</dd></div></dl>${original ? `<p>${e(original)}</p>` : ""}${imported ? `<small>Angaben übernommen. Du kannst sie weiter bearbeiten.</small>` : `<button class="secondary" data-action="apply-cultivar" type="button">Angaben übernehmen</button>`}</article>`;
    },

    _renderCreatePlan() {
      const draft = this._createDraft;
      const chosen = draft.stage_plan;
      const connected = (this._activeTent()?.bindings || []).filter(b=>!b.ended_at).length;
      return `<section class="create-step plan-step"><h3>Wo steht ${e(draft.nickname || draft.plant_name)} heute?</h3>
        <div class="phase-picker">${chosen.map(stage=>`<button type="button" data-action="choose-start" data-stage="${e(stage)}" aria-pressed="${stage===draft.initial_stage}">${buddy(draft.companion,growthArt(stage)||"neutral")}<span>${e(stageLabel(stage))}</span></button>`).join("")}</div>
        <div class="intro-fields">
          <label class="date-row">Gepflanzt am<input data-create-field="planted_at" type="datetime-local" value="${e(draft.planted_at)}"></label>
          <details class="extras" data-part-key="create-sensors"><summary>${icon("drop")} Sensoren verbinden <small>${connected ? `${connected} Zeltwerte vorhanden` : "Optional"}</small></summary>
            <p>Eigene Fühler misst du später im Zeltcheck ein. Die Zeltwerte sind für alle Pflanzen sichtbar.</p>
        <div class="sensor-create"><header><h3>Sensoren</h3><span>optional</span></header>${draft.bindings.map((binding, index) => `<div class="sensor-create-row"><select data-create-binding-metric="${index}">${METRICS.map((metric) => `<option value="${metric.key}" ${binding.metric_type === metric.key ? "selected" : ""}>${e(metric.label)}</option>`).join("")}</select><select data-create-binding-entity="${index}"><option value="">Nicht zuordnen</option>${this._sensorOptions(binding.metric_type, binding.entity_id)}</select><select data-create-binding-owner="${index}"><option value="plant" ${binding.owner_type === "plant" ? "selected" : ""}>Pflanze</option><option value="tent" ${binding.owner_type === "tent" ? "selected" : ""}>Growzelt</option></select><button class="icon-button" data-action="remove-create-binding" data-index="${index}" type="button" aria-label="Sensorzeile entfernen">${icon("mdi:close")}</button></div>`).join("")}<button class="quiet" data-action="add-create-binding" type="button">${icon("mdi:plus")} Sensor hinzufügen</button></div>
          </details>
          <details class="extras" data-part-key="create-settings"><summary>${icon("looks")} Phasen und Ausstattung</summary>
        <fieldset class="stage-choice"><legend>Phasenplan</legend>${[...new Set([...draft.stage_plan, "Germination", "Seedling", "Vegetative", "Flowering", "Harvested"])].map((stage) => `<label><input type="checkbox" data-create-stage="${e(stage)}" ${draft.stage_plan.includes(stage) ? "checked" : ""} ${stage === draft.initial_stage ? "disabled" : ""} /><span>${e(stageLabel(stage))}</span></label>`).join("")}</fieldset>
        <details class="optional-details"><summary>Topf, Erde und Lichtzyklus</summary><div class="form-grid"><label class="field"><span>Behälter</span><input data-create-field="container" value="${e(draft.container)}" placeholder="z. B. 7 L Endtopf" /></label><label class="field"><span>Substrat</span><input data-create-field="substrate" value="${e(draft.substrate)}" placeholder="z. B. All-Mix Erde" /></label><label class="field"><span>Lichtzyklus</span><input data-create-field="light_schedule" value="${e(draft.light_schedule)}" placeholder="z. B. 20:00 bis 14:00, 18/6" /></label></div></details>
        <details class="optional-details"><summary>Zeitangabe der Quelle</summary><div class="form-grid"><label class="field"><span>Minimum in Tagen</span><input data-create-duration="min_days" type="number" min="1" value="${e(draft.duration.min_days)}" /></label><label class="field"><span>Maximum in Tagen</span><input data-create-duration="max_days" type="number" min="1" value="${e(draft.duration.max_days)}" /></label><label class="field"><span>Bedeutung</span><input data-create-duration="meaning" value="${e(draft.duration.meaning)}" placeholder="Samen bis Ernte" /></label><label class="field"><span>Start-Ereignis</span><input data-create-duration="start_event" value="${e(draft.duration.start_event)}" placeholder="Nach Keimung" /></label><label class="field"><span>Quelle</span><input data-create-duration="source" value="${e(draft.duration.source)}" placeholder="Breeder-Seite" /></label><label class="field wide"><span>Originalangabe</span><input data-create-duration="original_text" value="${e(draft.duration.original_text)}" /></label></div></details>
          </details>
        </div>
      </section>`;
    },

    _renderCreateReview() {
      const draft = this._createDraft;
      const title = draft.nickname || draft.plant_name;
      const sensorCount = draft.bindings.filter(binding=>binding.entity_id).length;
      const rows = [
        ["Zelt",this._activeTent()?.name || "Growzelt"],
        ["Gepflanzt",new Date(draft.planted_at).toLocaleString("de-DE",{dateStyle:"medium",timeStyle:"short"})],
        ["Topf und Erde",[draft.container,draft.substrate].filter(Boolean).join(" · ")],
        ["Lichtzyklus",draft.light_schedule],
        ["Neue Sensoren",sensorCount || ""],
      ];
      return `<section class="create-step review-step">
        <h3>Alles bereit?</h3>
        <div class="pass"><div class="pass-image">${buddy(draft.companion,growthArt(draft.initial_stage)||"neutral")}</div>
          <div><h2>${e(title)}</h2><strong>${e(stageLabel(draft.initial_stage))}</strong>
          <p>${e([draft.strain,draft.breeder].filter(Boolean).join(" · "))}</p></div>
          <button type="button" class="quiet" aria-label="Pflanze bearbeiten" data-action="edit-step" data-step="1">${icon("pen")}</button>
        </div>
        <dl>${rows.filter(([,value])=>value).map(([label,value])=>`<div><dt>${label}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>
        <p>Du kannst später Fotos, Phasen und Messwerte ergänzen.</p>
      </section>`;
    },

    _renderJournalAttachments(draft) {
      const attachments = Array.isArray(draft?.attachments) ? draft.attachments : [];
      return `<section class="journal-media"><div class="journal-media-heading"><span>${this._journalFileBusy ? "Foto wird vorbereitet …" : "Fotos"}</span><label class="attachment-upload"><span>${icon("mdi:camera-plus-outline")} Foto hinzufügen</span><input data-journal-files type="file" accept="image/jpeg,image/png,image/webp" multiple ${this._journalFileBusy || this._busy ? "disabled" : ""} /></label></div>
        <small class="photo-hint">Neue Journalfotos werden über deine Home-Assistant-Anmeldung geladen.</small>
        ${attachments.length ? `<div class="journal-attachment-editor">${attachments.map((attachment, index) => {
        const src = attachment?.preview || attachment?.url;
        return `<article class="journal-attachment-item">${src ? `<img ${imageSource(src)} alt="${e(attachment.caption || attachment.file_name || "Journalfoto")}" />` : `<div class="attachment-placeholder">${icon("mdi:image-outline")}</div>`}<div><input data-journal-attachment-caption="${index}" value="${e(attachment.caption || "")}" placeholder="Bildunterschrift (optional)" aria-label="Bildunterschrift" /><small>${e(attachment.file_name || "Foto")}</small></div><button class="icon-button danger" data-action="remove-journal-attachment" data-index="${index}" type="button" aria-label="Foto entfernen">${icon("mdi:close")}</button></article>`;
      }).join("")}</div>` : ""}</section>`;
    },

    _renderJournalDrawer() {
      if (!this._journalEditorOpen) return "";
      const draft = this._journalDraft;
      const run = this._state.runs.find(item => item.id === draft.run_id);
      const shared = draft.linkedIds?.length > 1;
      const snapshot = draft.entry_id ? draft.sensor_snapshot : draft.backfill ? {} : this._sensorSnapshot(run);
      const context = Object.entries(snapshot).filter(([key]) => key !== "captured_at");
      const types = [...ENTRY_TYPES];
      if (!types.some(([type]) => draft.entry_type === type)) types.push([draft.entry_type, this._entryTypeLabel(draft.entry_type)]);
      const quick = [["free_text","Notiz","pen"],["water","Gießen","drop"],["inspect","Prüfen","inspect"]];
      const other = types.filter(([type]) => !quick.some(([key]) => type === key));
      const extra = other.some(([type])=>type===draft.entry_type);
      return `<div class="drawer-layer"><button class="modal-backdrop" data-action="close-journal-editor" type="button" aria-label="Editor schließen"></button>
        <aside class="journal-drawer" role="dialog" aria-modal="true" aria-labelledby="journal-title">
        <header><h2 id="journal-title">${draft.entry_id ? "Eintrag bearbeiten" : draft.backfill ? "Eintrag nachtragen" : draft.photoFirst ? "Foto hinzufügen" : "Neuer Eintrag"}</h2>${this._dialogClose()}</header>
        <div class="drawer-body">
          <div class="journal-subject">
            <div class="panorama">${run ? plantAvatar(this,run) : icon("home")}</div>
            ${shared ? `<p>${e(this._state.runs.filter(r => draft.linkedIds.includes(r.id)).map(plantName).join(", "))}</p>` :
              `<label class="field">Pflanze<select data-journal-field="run_id" ${draft.entry_id ? "disabled" : ""}>${this._state.runs.map(r => `<option value="${e(r.id)}" ${draft.run_id === r.id ? "selected" : ""}>${e(plantName(r))}${isArchived(r) ? " (Archiv)" : ""}</option>`).join("")}</select></label>`}
            <label class="field">Zeitpunkt<input data-journal-occurred-at data-journal-field="occurred_at" type="datetime-local" value="${e(draft.occurred_at)}"></label>
          </div>
          ${draft.backfill ? "<p>Gestern ist voreingestellt. Wähle den tatsächlichen Zeitpunkt. Aktuelle Sensorwerte bleiben außen vor.</p>" : ""}
          ${draft.photoFirst ? this._renderJournalAttachments(draft) : ""}
          <div class="write-kind" role="group" aria-label="Art des Eintrags">
            ${quick.map(([type,label,symbol])=>`<button class="secondary" type="button" data-action="set-journal-type" data-entry-type="${type}" aria-pressed="${draft.entry_type === type}">${icon(symbol)}${label}</button>`).join("")}
            <select data-journal-field="entry_type" aria-label="Weitere Eintragsarten" class="${extra ? "picked" : ""}">
              <option value="" disabled ${extra ? "" : "selected"}>Weitere</option>
              ${other.map(([type,label]) => `<option value="${e(type)}" ${draft.entry_type === type ? "selected" : ""}>${e(type==="stage_change"?"Phasenwechsel":type==="harvest"?"Ernte":label)}</option>`).join("")}
            </select>
          </div>
          <div class="write-note" data-part-key="note-area">
            ${draft.entry_type === "water" ? `<div class="quantity"><label class="field">Menge in ml · optional<input data-journal-field="amount_ml" type="number" step="any" min="0" inputmode="decimal" value="${e(draft.amount_ml ?? "")}"></label>
              ${this._previousAmount() ? `<button type="button" class="secondary" data-action="repeat-amount">Wie zuletzt · ${e(this._previousAmount())} ml</button>` : ""}</div>` : ""}
            <label class="field" data-part-key="note-text">Was ist passiert?<textarea data-journal-field="text" rows="2" placeholder="${draft.entry_type==="water" || draft.entry_type==="inspect" ? "Notiz ergänzen, wenn du magst" : "Was ist dir aufgefallen?"}">${e(draft.text)}</textarea></label>
          </div>
          ${draft.photoFirst ? "" : this._renderJournalAttachments(draft)}
          <details class="extras revisit" data-part-key="revisit" ${draft.follow_up ? "open" : ""}><summary>${icon("clock")} Wiedervorlage in PlantRun</summary>
            <label class="field">Wann möchtest du wieder nachsehen?<input data-journal-field="follow_up" type="datetime-local" value="${e(draft.follow_up)}"></label>
          </details>
          ${context.length ? `<details class="extras sensor-context"><summary>${draft.entry_id ? "Gespeicherte Sensorwerte" : "Aktuelle Sensorwerte beim Speichern"} (${context.length})</summary>
            ${context.map(([key,value]) => `<p>${e(this._hass?.states?.[key]?.attributes?.friendly_name || key)} · ${e(value)}</p>`).join("")}</details>` : ""}
          ${this._dialogError ? `<p class="dialog-error" role="alert">${e(this._dialogError)}</p>` : ""}
        </div><footer><span>Strg + Enter speichert</span><button class="primary" data-action="save-journal-entry" type="button" ${this._busy || this._journalFileBusy ? "disabled" : ""}>${icon("check")} Speichern</button></footer></aside></div>`;
    },

    _renderPlantDialog() {
      if (!this._plantDraft) return "";
      const fields = [["plant_name","Pflanzenname"],["nickname","Spitzname"],["planted_at","Pflanzzeitpunkt"],["container","Behälter"],["substrate","Substrat"]];
      return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" aria-label="Schließen"></button><section class="modal sheet plant-sheet" role="dialog" aria-modal="true" aria-label="Pflanze bearbeiten">
        <header><h2>Pflanze bearbeiten</h2>${this._dialogClose()}</header>
        <div class="confirm-body">${this._pickFriend(this._plantDraft,"choose-companion",growthAt(this._selectedRun()))}
          <div class="paired-fields">${fields.map(([key,label]) =>
          `<label class="field">${label}<input type="${key === "planted_at" ? "datetime-local" : "text"}" data-plant-field="${key}" value="${e(this._plantDraft[key])}"></label>`).join("")}</div>
          ${this._dialogError ? `<p role="alert">${e(this._dialogError)}</p>` : ""}</div>
        <footer><button class="secondary" data-action="close-dialog">Abbrechen</button><button class="primary" data-action="save-plant">Speichern</button></footer></section></div>`;
    },

    _renderPlanDialog() {
      if (!this._plan) return "";
      const run = this._selectedRun();
      return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" aria-label="Schließen"></button><section class="modal sheet plan-sheet" role="dialog" aria-modal="true" aria-label="Phasen bearbeiten">
        <header><h2>Phasen bearbeiten</h2>${this._dialogClose()}</header>
        <div class="confirm-body"><p>Reihenfolge für ${e(plantName(run))}. Bisherige Wechsel bleiben im Verlauf.</p>
        ${this._plan.map((stage, index) => `<div class="plan-row" data-part-key="plan-${e(stage)}">
          <span>${index+1}</span>${buddy(companionIndex(this,run),growthArt(stage)||"neutral")}
          <b>${e(stageLabel(stage))}${stage===currentStage(run) ? `<small>Aktuell</small>` : ""}</b>
          <button class="icon-button" data-action="move-stage" data-index="${index}" data-step="-1" aria-label="${e(stageLabel(stage))} nach oben" ${index ? "" : "disabled"}>${icon("arrow")}</button>
          <button class="icon-button" data-action="move-stage" data-index="${index}" data-step="1" aria-label="${e(stageLabel(stage))} nach unten" ${index === this._plan.length-1 ? "disabled" : ""}>${icon("arrow")}</button>
          <button class="icon-button danger" data-action="remove-stage" data-index="${index}" aria-label="${e(stageLabel(stage))} entfernen" ${stage === currentStage(this._selectedRun()) ? "disabled" : ""}>${icon("close")}</button></div>`).join("")}
        <div class="plan-add"><input data-new-stage value="${e(this._newStage)}" placeholder="Eigene Phase" aria-label="Eigene Phase"><button class="secondary" data-action="add-stage">Hinzufügen</button></div>
        ${this._dialogError ? `<p role="alert">${e(this._dialogError)}</p>` : ""}</div>
        <footer><button class="secondary" data-action="close-dialog">Abbrechen</button><button class="primary" data-action="save-plan">Speichern</button></footer></section></div>`;
    },

    _renderStageDialog() {
      if (!this._stageDraft) return "";
      const run = this._selectedRun();
      const index = companionIndex(this,run);
      const target = growthArt(this._stageDraft.stage) || growthAt(run);
      return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" type="button" aria-label="Phasenwechsel schließen"></button><section class="modal sheet step-sheet" role="dialog" aria-modal="true" aria-labelledby="stage-title"><header><div><span class="overline">${e(plantName(run))}</span><h2 id="stage-title">Phase wechseln</h2></div>${this._dialogClose()}</header><div class="confirm-body"><div class="change-preview panorama"><div>${buddy(index,growthAt(run))}<b>${e(stageLabel(currentStage(run)))}</b></div>
        ${icon("arrow")}<div>${buddy(index,target)}<b>${e(stageLabel(this._stageDraft.stage))}</b></div></div><label class="field"><span>Wechselzeitpunkt</span><input data-stage-occurred-at type="datetime-local" value="${e(this._stageDraft.occurred_at)}" /></label><small>${target === "jar" ? "Das Archivieren und die Erntedaten bleiben ein eigener Schritt." : "Der bestätigte Wechsel bleibt im Phasenverlauf."}</small>${this._dialogError ? `<p class="dialog-error" role="alert">${e(this._dialogError)}</p>` : ""}</div><footer><button class="secondary" data-action="close-dialog" type="button">Abbrechen</button><button class="primary" data-action="confirm-stage-change" type="button">Wechsel bestätigen</button></footer></section></div>`;
    },

    _renderBindingDialog() {
      if (!this._bindingEditorOpen) return "";
      const run = this._state.runs.find((item) => item.id === this._bindingDraft.run_id);
      const tent = this._activeTent();
      const active = bindingsFor(run, tent).filter((binding) => !binding?.ended_at);
      const draft = this._bindingDraft;
      const selected = active.find(b => b.owner_type === draft.owner_type && b.metric_type === draft.metric_type);
      const id = entityIdFor(selected);
      const metric = METRICS.find(m=>m.key === draft.metric_type);
      const owner = draft.owner_type === "tent" ? tent?.name || "Zelt" : plantName(run);
      const issue = selected && bindingIssue(selected,this._state,this._hass.states);
      return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" type="button" aria-label="Sensoren schließen"></button>
        <section class="modal sheet sensor-sheet" role="dialog" aria-modal="true" aria-labelledby="binding-title">
          <header><h2 id="binding-title">Sensoren verwalten</h2>${this._dialogClose()}</header>
          <div class="confirm-body">
            <div class="journal-subject">
              <div class="panorama">${draft.owner_type==="plant" && run ? plantAvatar(this,run) : icon("home")}</div>
              <label class="field">Für wen?<select data-binding-field="owner_type">
                ${run ? `<option value="plant" ${draft.owner_type==="plant"?"selected":""}>${e(plantName(run))}</option>` : ""}
                <option value="tent" ${draft.owner_type==="tent"?"selected":""}>Gesamtes Zelt</option></select></label>
              <label class="field">Messwert<select data-binding-field="metric_type">${METRICS.map(m=>`<option value="${m.key}" ${m.key===draft.metric_type?"selected":""}>${e(m.label)}</option>`).join("")}</select></label>
            </div>
            <div class="binding-now">
              ${icon(metric.icon)}<div><b>${e(metric.label)} · ${e(owner)}</b>
              <small>${id ? e(this._hass.states[id]?.attributes?.friendly_name || id) : "Noch kein Sensor zugeordnet"}</small></div>
              <strong>${id ? e(this._entityDisplay(id).value) : "–"}</strong>
              ${issue ? `<small class="caution">${e(issue)}</small>` : ""}
            </div>
            <label class="field">${id ? "Sensor wechseln" : "Sensor aus Home Assistant"}<select data-binding-field="entity_id"><option value="">Sensor wählen</option>${this._sensorOptions(draft.metric_type, draft.entity_id)}</select></label>
            <p>${id ? "Beim Wechsel bleibt der bisherige Verlauf erhalten." : "Die Aufzeichnung beginnt mit der Zuordnung."}</p>
            <details class="extras" data-part-key="connections"><summary>Alle Zuordnungen (${active.length})</summary>
              <div class="binding-list">${active.map(binding => `<div class="sensor-create-row"><span><strong>${e(METRICS.find(m=>m.key===binding.metric_type)?.label || binding.metric_type)} · ${binding.owner_type==="tent"?"Zelt":"Pflanze"}</strong>
                <small>${e(entityIdFor(binding))}</small><small class="caution">${e(bindingIssue(binding,this._state,this._hass.states))}</small></span>
                <button class="quiet" data-action="clear-binding" data-owner-type="${e(binding.owner_type)}" data-metric="${e(binding.metric_type)}" type="button">Zuordnung beenden</button></div>`).join("")}</div>
            </details>
            ${this._dialogError ? `<p class="dialog-error" role="alert">${e(this._dialogError)}</p>` : ""}
          </div>
          <footer><button class="secondary" data-action="close-dialog" type="button">Abbrechen</button><button class="primary" data-action="save-binding" type="button" ${this._busy || !draft.entity_id || draft.entity_id===id ? "disabled" : ""}>${id ? "Wechseln" : "Zuordnen"}</button></footer>
        </section></div>`;
    },

    _renderArchiveDialog() {
      if (!this._archiveRunId) return "";
      const run = this._state.runs.find((item) => item.id === this._archiveRunId);
      const archived = isArchived(run);
      const draft = this._outcome;
      return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" type="button" aria-label="Schließen"></button><section class="modal sheet finish-sheet" role="dialog" aria-modal="true" aria-labelledby="archive-title">
        <header><h2 id="archive-title">${archived ? "Ergebnis bearbeiten" : "Lauf abschließen"}</h2>${this._dialogClose()}</header>
        <div class="confirm-body">
          <div class="finish-scene panorama">${plantAvatar(this,run)}<div><b>${e(plantName(run))}</b><span>Seit ${e(formatDate(runStart(run)))}</span><span>${icon("book")} ${run.journal_entries.length} ${run.journal_entries.length===1?"Eintrag":"Einträge"}</span></div></div>
          ${archived ? "" : `<p>Hier endet der Sensorverlauf. Fotos und Journal bleiben im Archiv.</p>
          <label class="field">Abschluss<input type="datetime-local" data-outcome="ended_at" value="${e(draft.ended_at)}"></label>`}
          <label class="field">Trockengewicht in g · optional<input type="number" step="any" min="0" data-outcome="dry_yield_g" value="${e(draft.dry_yield_g)}"></label>
          <label class="field">Was nimmst du für den nächsten Lauf mit?<textarea rows="3" data-outcome="summary">${e(draft.summary)}</textarea></label>
          ${this._dialogError ? `<p role="alert">${e(this._dialogError)}</p>` : ""}
        </div><footer><button class="secondary" data-action="close-dialog" type="button">Abbrechen</button><button class="primary" data-action="confirm-archive" type="button">${archived ? "Speichern" : "Abschließen und archivieren"}</button></footer></section></div>`;
    },

    _renderDeleteRunDialog() {
      if (!this._deleteRunId) return "";
      const run = this._state.runs.find((item) => item.id === this._deleteRunId);
      const name = this._runName(run);
      return `<div class="dialog-layer danger-layer"><button class="modal-backdrop" data-action="close-dialog" type="button" aria-label="Schließen"></button><section class="modal compact-modal danger-modal" role="dialog" aria-modal="true" aria-labelledby="delete-run-title"><header><div><span class="overline">${icon("alert")} ${e(name)}</span><h2 id="delete-run-title">Dauerhaft löschen</h2></div>${this._dialogClose()}</header><div class="confirm-body"><p>Diese Aktion kann nicht rückgängig gemacht werden.</p><p>Pflanze, Lauf, Phasen, eigene Fotos, Journal und PlantRun-Sensorzuordnungen verschwinden. Home Assistant Recorder-Daten gehören weiterhin Home Assistant und werden nicht gelöscht.</p><label class="field"><span>Tippe <b>${e(name)}</b> zur Bestätigung</span><input data-delete-confirmation autocomplete="off" value="${e(this._deleteConfirmation)}" /></label></div><footer><button class="secondary" data-action="close-dialog" type="button">Abbrechen</button><button class="danger-button" data-action="confirm-delete-run" type="button" ${this._deleteConfirmation === name ? "" : "disabled"}>Dauerhaft löschen</button></footer></section></div>`;
    },

    _renderDeleteJournalDialog() {
      if (!this._deleteJournalDraft) return "";
      const entry = this._state.journal_entries.find(row=>row.id === this._deleteJournalDraft.entry_id);
      return `<div class="dialog-layer"><button class="modal-backdrop" data-action="close-dialog" type="button" aria-label="Schließen"></button><section class="modal compact-modal" role="dialog" aria-modal="true" aria-labelledby="delete-entry-title"><header><h2 id="delete-entry-title">Journaleintrag löschen?</h2>${this._dialogClose()}</header><div class="confirm-body">${entry ? `<b>${e(journalKind(entry)[1])} · ${e(formatDate(entry.occurred_at,true))}</b>` : ""}<p>Der Eintrag wird mit seinen PlantRun-Fotos für alle verknüpften Pflanzen dauerhaft entfernt.</p></div><footer><button class="secondary" data-action="close-dialog" type="button">Abbrechen</button><button class="danger-button" data-action="confirm-delete-journal-entry" type="button">Eintrag löschen</button></footer></section></div>`;
    },
  };
}
