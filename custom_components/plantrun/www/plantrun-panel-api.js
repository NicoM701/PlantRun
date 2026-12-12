/**
 * The complete transport interface used by the sidebar application.
 *
 * Mutations return the updated PlantRun state. Callers never have to know
 * which records were touched or issue follow-up reads to repair local state.
 */
export class PlantRunApi {
  constructor(hass = null) {
    this.hass = hass;
  }

  setHass(hass) {
    this.hass = hass;
  }

  _requireHass() {
    if (!this.hass) throw new Error("Home Assistant ist noch nicht verbunden.");
    return this.hass;
  }

  async doorPrompt(rule) {
    return this._requireHass().callWS({
      type:"plantrun/door_prompt",
      ...(rule ? {rule} : {}),
    });
  }

  async photo(url) {
    return this._requireHass().callWS({type:"plantrun/journal_photo",url});
  }

  async getState() {
    return this._requireHass().callWS({ type: "plantrun/get_state" });
  }

  async command(command, payload = {}) {
    return this._requireHass().callWS({
      type: "plantrun/command",
      command,
      payload,
    });
  }

  async searchCultivar(breeder, query) {
    return this._requireHass().callWS({
      type: "plantrun/search_cultivar",
      breeder: String(breeder || "").trim(),
      query: String(query || "").trim(),
    });
  }

  async recentReadings(ids, start, end) {
    const query = new URLSearchParams({
      filter_entity_id: ids.join(","), end_time:new Date(end).toISOString(),
      minimal_response:"true", significant_changes_only:"true",
    });
    const data = await this._requireHass().callApi(
      "GET", `history/period/${encodeURIComponent(new Date(start).toISOString())}?${query}`,
    );
    return Object.fromEntries((data || []).filter(rows => ids.includes(rows?.[0]?.entity_id))
      .map(rows => [rows[0].entity_id,rows]));
  }

  async getHistoryWithUnits(entityId, start, end) {
    const query = new URLSearchParams({
      filter_entity_id:entityId, end_time:new Date(end).toISOString(),
      significant_changes_only:"true",
    });
    const data = await this._requireHass().callApi(
      "GET", `history/period/${encodeURIComponent(new Date(start).toISOString())}?${query}`,
    );
    return Array.isArray(data?.[0]) ? data[0] : [];
  }

  async getRecorderHistory(entityId, start, end) {
    const hass = this._requireHass();
    const startIso = new Date(start).toISOString();
    const endIso = new Date(end).toISOString();
    const query = new URLSearchParams({
      filter_entity_id: entityId,
      end_time: endIso,
      minimal_response: "true",
      no_attributes: "true",
      significant_changes_only: "true",
    });
    const response = await hass.callApi(
      "GET",
      `history/period/${encodeURIComponent(startIso)}?${query.toString()}`,
    );
    const rows = Array.isArray(response?.[0]) ? response[0] : [];
    return rows
      .filter(row => row?.state != null && String(row.state).trim() !== "")
      .map(row => ({
        value: Number(row.state),
        timestamp: row.last_changed || row.last_updated || "",
      }))
      .filter(point => Number.isFinite(point.value)
        && Date.parse(point.timestamp) >= Date.parse(startIso)
        && Date.parse(point.timestamp) <= Date.parse(endIso));
  }
}
