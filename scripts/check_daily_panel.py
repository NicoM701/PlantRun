"""Browser smoke test using the real v3 command layer and disposable in-memory data.

Run with python scripts/check_daily_panel.py (requires playwright and Chrome).
The browser only loads local modules. No network or Home Assistant instance needed.
"""
import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
from urllib.parse import urlparse

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tests.test_application_v3 import PlantRunApplication, PlantRunDomain, RecordingStorage


async def check():
    storage = RecordingStorage()
    app = PlantRunApplication(storage)
    now = datetime.now(timezone.utc)
    for name in ("Minze", "Rosmarin"):
        await app.execute("create_run", dict(
            run_name=name, plant_name=name, planted_at=(now - timedelta(days=14)).isoformat(),
            stage_plan=["Germination", "Seedling", "Vegetative"], initial_stage="Seedling",
            bindings=[dict(owner="plant", metric_type="soil_moisture",
                           entity_id="sensor.diesel_moisture" if name == "Minze" else "sensor.tangerine_moisture")],
        ))
    first, second = app.state()["runs"]
    await app.execute("set_binding", dict(
        owner="tent", owner_id=first["tent_id"], metric_type="temperature",
        entity_id="sensor.growzelt_temperature", occurred_at=(now - timedelta(days=20)).isoformat(),
    ))
    await app.execute("set_binding", dict(
        owner="plant", owner_id=first["id"], metric_type="soil_moisture",
        entity_id="sensor.tangerine_moisture", occurred_at=(now - timedelta(days=4)).isoformat(),
    ))

    async def bridge(message):
        if message["type"] == "plantrun/get_state":
            return app.state()
        if message["type"] == "plantrun/search_cultivar":
            return {"results": [{"name": "Basilikum", "breeder": "Test"}]}
        assert message["type"] == "plantrun/command"
        return await app.execute(message["command"], message["payload"])

    async def local_only(route):
        url = urlparse(route.request.url)
        path = (ROOT / url.path.lstrip("/")).resolve()
        if url.hostname != "plantrun.test" or ROOT not in path.parents or not path.is_file():
            return await route.abort()
        mime = {".js":"text/javascript", ".webp":"image/webp", ".woff2":"font/woff2"}.get(path.suffix,"text/html")
        await route.fulfill(path=path, content_type=mime + "; charset=utf-8")

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="chrome", headless=True)
        page = await browser.new_page(timezone_id="Europe/Berlin")
        page.set_default_timeout(3400)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        await page.expose_function("plantRunTestBridge", bridge)
        await page.route("**/*", local_only)
        await page.goto("https://plantrun.test/tests/frontend_harness.html")
        find = page.locator
        async def click(action):
            await find(f'[data-action="{action}"]').first.click()

        async def fits():
            assert await find("main").evaluate("el=>el.scrollWidth <= el.clientWidth+1")
            assert await find(".mast").evaluate("el=>el.scrollWidth <= el.clientWidth+1")

        await find(".plant-gallery").wait_for()
        for width in [320, 390, 768, 1024, 1360]:
            await page.set_viewport_size(dict(width=width, height=860))
            for look in ["island", "pixel"]:
                await click("looks")
                await find(f'[data-look="{look}"]').click()
                await fits()
                assert await find(".look-button .glyph").is_visible()
                assert await find(".theme-toggle .tile" if look == "pixel" else ".theme-toggle .curve").is_visible()
                assert await find(".actor .phase-now").count() == 2
            await click("toggle-theme")
        await page.evaluate("document.fonts.ready")
        assert await page.evaluate('document.fonts.check("700 16px PRPixel")')
        assert await find(".actor").first.locator(".buddy").get_attribute("data-growth") == "young"
        await click("album")
        assert await find(".evolution>.now").count() == 1
        assert await find(".evolution .buddy").count() == 5
        await find('.evolution [data-stage="Vegetative"]').click()
        assert await find(".change-preview .buddy").last.get_attribute("data-growth") == "leaves"
        await page.keyboard.press("Escape")
        assert app.state()["runs"][0]["current_stage"] == "Seedling"
        await click("album")
        await click("edit-plant")
        await find("[data-action=choose-companion]").nth(2).click()
        await click("save-plant")
        await find(".dialog-layer").wait_for(state="detached")
        assert app.state()["plants"][0]["companion"] == 2
        await click("open-setup")
        assert "Mehreren Pflanzen zugeordnet" in await find(".setup-form").inner_text()
        assert await find("[data-rule=enabled]").count() == 0
        await find(".style-switch [data-look=island]").click()
        await find(".look-island .setup-modal").wait_for()
        await find(".check-tabs [data-tab=targets]").click()
        await find("[data-bound=maximum]").first.fill("24")
        await click("save-limits")
        await find(".meter-list .range-out").first.wait_for()
        assert "Zu hoch" in await find(".source-group").first.inner_text()
        assert any(b.get("target", {}).get("maximum")==24 for b in app.state()["sensor_bindings"])
        await find(".style-switch [data-look=pixel]").click()
        await page.keyboard.press("Escape")
        await click("start-round")
        await click("quick")
        await find("[data-action=undo]").wait_for()
        entry = app.state()["journal_entries"][0]
        assert entry["run_ids"] == [first["id"]]
        assert "sensor.growzelt_temperature" in entry["sensor_snapshot"]
        assert "sensor.diesel_moisture" not in entry["sensor_snapshot"]
        assert await find(".actor[aria-pressed=true]").get_attribute("data-run-id") == second["id"]
        await click("undo")
        await find("[data-action=undo]").wait_for(state="detached")
        assert not app.state()["journal_entries"]
        assert await find(".actor[aria-pressed=true]").get_attribute("data-run-id") == first["id"]
        await click("stop-round")
        await page.set_viewport_size(dict(width=360, height=740))
        await find(".actor").nth(1).click()
        await click("open-journal-editor")
        text = find("textarea[data-journal-field=text]")
        await text.fill("Morgen schauen <Test>")
        await find("[data-journal-field=follow_up]").fill("2026-12-20T14:00")
        await text.press("Control+Enter")
        await find(".upcoming").wait_for()
        assert app.state()["journal_entries"][0]["run_ids"] == [second["id"]]
        storage.domain = PlantRunDomain.from_state(storage.commits[-1])
        await page.reload()
        await click("follow-up")
        await find(".upcoming").wait_for(state="detached")
        await find(".mobile-nav [data-screen=journal]").click()
        assert "Morgen schauen <Test>" in await find(".journal-history").inner_text()
        await click("toggle-event")
        await click("follow-up")
        await click("edit-journal-entry")
        await text.fill("Nachtrag")
        await click("save-journal-entry")
        await find(".journal-drawer").wait_for(state="detached")
        assert app.state()["journal_entries"][0]["text"] == "Nachtrag"
        await find(".mobile-nav [data-screen=overview]").click()
        await click("open-run")
        await fits()
        await find("[data-period]").select_option("1")
        assert "sensor.diesel_moisture" in await find(".history-link").get_attribute("href")
        await click("edit-plan")
        await find("[data-new-stage]").fill("Eigene Phase")
        await click("add-stage")
        await find("[data-action=move-stage][data-step='-1']").last.click()
        await click("save-plan")
        await find("[data-stage='Eigene Phase']").click()
        await click("confirm-stage-change")
        await find(".dialog-layer").wait_for(state="detached")
        assert app.state()["runs"][0]["current_stage"] == "Eigene Phase"
        await click("request-archive")
        await find("[data-outcome=dry_yield_g]").fill("15.5")
        await click("confirm-archive")
        await find(".archive-list").wait_for()
        await click("open-run")
        await click("select-metric")
        assert await find(".current-reading strong").inner_text() == "–"
        await click("request-archive")
        await find("[data-outcome=dry_yield_g]").fill("16")
        await click("confirm-archive")
        await find(".dialog-layer").wait_for(state="detached")
        assert app.state()["runs"][0]["harvest_details"]["dry_yield_g"] == 16
        await click("edit-plant")
        await find("[data-plant-field=container]").fill("Keramik")
        await click("save-plant")
        await find(".dialog-layer").wait_for(state="detached")
        assert app.state()["plants"][0]["container"] == "Keramik"
        await click("reuse-run")
        assert await find("[data-create-field=container]").input_value() == "Keramik"
        await click("create-next")
        await click("create-next")
        await click("submit-create")
        await find(".dialog-layer").wait_for(state="detached")
        copied = app.state()["runs"][-1]
        assert copied["name"] == "Minze (2)"
        assert copied["stage_plan"] == app.state()["runs"][0]["stage_plan"]
        assert len(copied["stage_history"]) == 1
        assert not any(b["owner_id"] == copied["id"] for b in app.state()["sensor_bindings"])
        await click("open-create")
        await find("[data-create-field=strain]").fill("Basil")
        await find("[data-create-field=breeder]").fill("Test")
        await click("preview-cultivar")
        assert await find("[data-create-field=strain]").input_value() == "Basil"
        await click("apply-cultivar")
        await click("create-next")
        await click("create-next")
        await click("submit-create")
        await find(".dialog-layer").wait_for(state="detached")
        assert app.state()["runs"][-1]["name"] == "Basilikum"
        await page.set_viewport_size(dict(width=1260, height=800))
        await find("plantrun-dashboard-panel").evaluate('el => el.style.width = "640px"')
        await find(".mobile-nav [data-screen=overview]").click()
        await fits()
        await click("quick")
        await find(".toast [data-action=edit-journal-entry]").click()
        await text.fill("Ergänzt")
        await find("[data-journal-field=amount_ml]").fill("250")
        await click("save-journal-entry")
        await find(".journal-drawer").wait_for(state="detached")
        assert app.state()["journal_entries"][-1]["text"] == "Ergänzt"
        assert app.state()["journal_entries"][-1]["details"]["amount_ml"] == 250
        await click("open-journal-editor")
        await find("[data-journal-field=entry_type]").select_option("water")
        await click("repeat-amount")
        assert await find("[data-journal-field=amount_ml]").input_value() == "250"
        await page.keyboard.press("Escape")
        await find(".mobile-nav [data-screen=journal]").click()
        await find("[data-action=journal-type][data-entry-type=water]").click()
        assert await find(".event-line").count() == 1
        assert "250 ml" in await find(".event-line").inner_text()
        await find(".mobile-nav [data-screen=overview]").click()
        await page.locator("plantrun-dashboard-panel").evaluate('el => el.style.width = "100%"')
        for n in range(4):
            await app.execute("create_run",dict(
                run_name=f"Long {n}", plant_name=f"Schmetterlingsblütler vom Fensterbrett {n}",
                planted_at=now.isoformat(),
            ))
        await page.reload()
        await find(".plant-gallery").wait_for()
        for width in [320, 390, 740, 1060, 1440]:
            await page.set_viewport_size(dict(width=width,height=820))
            for look in ["island","pixel"]:
                await click("looks")
                await find(f'[data-look="{look}"]').click()
                await find(".selector button").last.click()
                assert "Fensterbrett 3" in await find(".specimen h2").inner_text()
                await fits()
        await page.set_viewport_size(dict(width=390, height=844))
        await click("start-round")
        await click("skip-round")
        await click("open-journal-editor")
        await text.fill("Runde")
        await click("save-journal-entry")
        await find(".journal-drawer").wait_for(state="detached")
        for _ in range(4):
            await page.wait_for_timeout(640)
            await click("quick")
            await find(".toast [data-action=undo]").wait_for()
        assert "Runde komplett" in await find(".guide").inner_text()
        assert len({e["run_ids"][0] for e in app.state()["journal_entries"]}) == 7
        await click("show-event")
        assert await find(".event-line[aria-expanded=true]").count() == 1
        await click("day")
        await fits()
        await page.goto("https://plantrun.test/tests/frontend_harness.html?round=1")
        await find(".plant-gallery").wait_for()
        assert "round=" not in page.url
        assert not errors, errors
        print("PASS: layouts, quick entry, undo, reload, follow-up, editing, history, stages, archive, creation")
        await browser.close()


if __name__ == "__main__":
    asyncio.run(check())
