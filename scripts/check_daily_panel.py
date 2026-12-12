"""Browser smoke test using the real v3 command layer and disposable in-memory data.

Run with python scripts/check_daily_panel.py (requires Playwright and its Chromium headless shell).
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


async def check_long_content(page):
    """Stress the actual panel at sidebar widths, including intrinsic grid overflows."""
    await page.set_viewport_size(dict(width=1360, height=800))
    await page.evaluate("document.fonts.ready")
    await page.evaluate("""async () => {
      await import("../custom_components/plantrun/www/plantrun-card.js");
      await import("../custom_components/plantrun/www/plantrun-card-editor.js");
    }""")
    issues = await page.locator("plantrun-dashboard-panel").evaluate("""panel => {
      const root=panel.shadowRoot, word="Schmetterlingsblütenzauber".repeat(4);
      const failures=[];
      const widths=[320,360,390,540,640,720,768,1024,1360];
      const check=(condition,where)=>{if(!condition) failures.push(where)};
      function bounds(container,where) {
        for(const el of container.querySelectorAll("main,header,footer,article,section,button,div,aside,nav,label,h1,h2,h3,p,summary,dl,dd")) {
          if(!el.clientWidth || el.scrollWidth<=el.clientWidth+2)continue;
          const style=getComputedStyle(el);
          if(style.textOverflow==="ellipsis" || el.matches(".garden-shelf,.filmstrip,.selector,.photos>div"))continue;
          failures.push([where,el.className || el.tagName,el.scrollWidth,el.clientWidth]);
        }
      }
      const run=panel._state.runs.find(r=>r.status==="active");
      const past=panel._state.runs.find(r=>r.status==="archived");
      run.plant.name=run.name=word;
      run.plant.strain={name:word,breeder:word};
      run.current_stage=word;
      run.stage_plan.push(word);
      run.stage_history.at(-1).to_stage=word;
      run.journal_entries.forEach(j=>j.text=word);
      past.plant.name=past.name=word;
      past.harvest_details={summary:word,dry_yield_g:123456.78};
      panel._activeTent().name=word;
      for(const sensor of Object.values(panel._hass.states)) {
        sensor.attributes.friendly_name=word;
        sensor.state="12345678.91";
      }
      panel._selectedRunId=run.id;
      panel._weekAnchor=Date.now();
      panel._weekData=[];
      const scan=name=>{
        panel.render();
        for(const width of widths) {
          panel.style.width=width+"px";
          const stamp=[panel._look,name,width].join("/");
          bounds(root,stamp);
          for(const el of root.querySelectorAll(".garden-label,.week-letter>header>div,.memory-shot>span:last-child,.garden-shelf b")) {
            const css=getComputedStyle(el);
            const inset=el.closest(".memory-shot,.garden-shelf") ? 10 : 12;
            check(parseFloat(css.paddingLeft)>=inset && parseFloat(css.paddingRight)>=inset,stamp+" inset");
          }
          for(const selector of [".binding-now",".week-turn",".garden-label",".memory-shot",".stage-target"]) {
            for(const box of root.querySelectorAll(selector)) {
              check(box.scrollHeight<=box.clientHeight+2,stamp+" height "+selector);
            }
          }
          const close=root.querySelector('[role=dialog] header .icon-button');
          if(close) {
            const a=close.getBoundingClientRect(), b=close.closest("header").getBoundingClientRect();
            check(a.right<=b.right && a.width>=40,stamp+" close");
          }
        }
      };
      for(const look of ["pixel","island"]) {
        panel._look=look;
        panel._theme=look==="pixel"?"dark":"light";
        for(const screen of ["overview","week","archive","journal","run"]) {
          panel._screen=screen;
          scan(screen);
        }
        check(root.querySelector(".workspace-identity h1").textContent===word,look+" full name");
        panel._albumOpen=true;
        scan("album");
        panel._closeDialogs();
        panel._openBindingEditor(run.id);
        scan("bindings");
        panel._closeDialogs();
        panel._deleteRunId=run.id;
        scan("delete");
        panel._closeDialogs();
        panel._handleDailyAction({action:"reuse-run",runId:past.id});
        panel._createDraft.previousSummary=word;
        panel._createDraft.strain=word;
        for(const step of [1,2,3]) {
          panel._createStep=step;
          scan("create"+step);
        }
        panel._closeDialogs();
        panel._openSetup();
        scan("setup");
        panel._closeDialogs();
      }
      for(const tag of ["plantrun-card","plantrun-card-editor"]) {
        const card=document.createElement(tag);
        document.body.append(card);
        const item={id:"test",friendly_name:word,cultivar:{name:word},bindings:[
          {sensor_id:"sensor.growzelt_temperature",metric_type:"temperature"}]};
        card._config.run_id=item.id;
        card._run=item;
        card._runs=[item];
        card._hass=panel._hass;
        card._summary={energy_cost_display:"12.345.678,91 €"};
        card.render();
        for(const width of [260,320,390,440,700]) {
          card.style.width=width+"px";
          bounds(card.shadowRoot,tag+"/"+width);
        }
        card.remove();
      }
      return failures;
    }""")
    assert not issues, issues[:15]
    print("PASS: long names, labels, measurements, dialog controls and Lovelace card widths")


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
        if path.name == "plantrun-vendor.js" and "--agent" in sys.argv:
            path = ROOT / "scripts/panel-ui/node_modules/.test-panel.js"
        mime = {".js":"text/javascript", ".webp":"image/webp", ".woff2":"font/woff2"}.get(path.suffix,"text/html")
        await route.fulfill(path=path, content_type=mime + "; charset=utf-8")

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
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

        async def sample_geometry(selector):
            await page.evaluate("""selector => {
              const root=document.querySelector("plantrun-dashboard-panel").shadowRoot;
              const node=root.querySelector(selector);
              window.framesMeasured=[];
              window.measuring=true;
              function tick() {
                if(!window.measuring)return;
                const current=root.querySelector(selector);
                const r=current.getBoundingClientRect();
                window.framesMeasured.push([r.x,r.y,r.width,r.height,current===node]);
                requestAnimationFrame(tick);
              }
              tick();
            }""",selector)

        async def verify_geometry(stable_node=True):
            await page.wait_for_timeout(240)
            frames=await page.evaluate("()=>{window.measuring=false;return window.framesMeasured}")
            assert len(frames)>3,frames
            for values in list(zip(*frames))[:4]:
                assert max(values)-min(values)<1,(max(values),min(values))
            if stable_node:
                assert all(frame[-1] for frame in frames)
            print("stable bounds across",len(frames),"frames")

        await find(".plant-gallery").wait_for()
        await find(".return-note").wait_for()
        await click("catch-up")
        assert "nachtragen" in await find("#journal-title").inner_text()
        assert await find(".sensor-context").count() == 0
        await page.keyboard.press("Escape")
        if "--agent" in sys.argv:
            snapshot = await page.evaluate("window.testAgent.snapshot()")
            assert "Heute weitermachen" in {item.get("label") for item in snapshot}
            await page.evaluate("""window.testAgent.act({steps:[{ref:"Heute weitermachen", action:"press"}]})""")
        else:
            await click("continue-today")
        await find(".return-note").wait_for(state="detached")
        await page.reload()
        await find(".plant-gallery").wait_for()
        assert not await find(".return-note").count()
        await find(".actor").nth(1).click()
        await click("week")
        await find(".week-letter").wait_for()
        assert await find(".week-letter h1").inner_text()=="Rosmarin"
        await find(".week-turn button").first.click()
        await find("[data-week-run]").select_option(first["id"])
        assert await find(".week-letter h1").inner_text()=="Minze"
        for width in [320,390,640,1024]:
            await page.set_viewport_size(dict(width=width,height=820))
            await fits()
        await click("week-back")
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
        await find(".climate").click()
        assert "Mehreren Pflanzen zugeordnet" in await find(".setup-form").inner_text()
        assert await find("[data-rule=enabled]").count() == 0
        await sample_geometry(".setup-modal")
        await find(".style-switch [data-look=island]").click()
        await find(".look-island .setup-modal").wait_for()
        await find(".check-tabs [data-tab=targets]").click()
        await verify_geometry()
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
        await sample_geometry(".journal-drawer footer .primary")
        for kind in ("water","inspect","free_text"):
            await find(f"[data-action=set-journal-type][data-entry-type={kind}]").click()
            assert await text.input_value() == "Morgen schauen <Test>"
        await verify_geometry()
        await find(".revisit summary").click()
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
        assert await find(".book-cover .primary").evaluate(
            "b=>b.getBoundingClientRect().right<=b.parentElement.getBoundingClientRect().right")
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
        await find("[data-metric=temperature]").click()
        await click("open-binding-editor")
        assert await find("[data-binding-field=owner_type]").input_value() == "tent"
        assert await find("[data-binding-field=metric_type]").input_value() == "temperature"
        await sample_geometry(".sensor-sheet")
        await find("[data-binding-field=owner_type]").select_option("plant")
        await find("[data-binding-field=metric_type]").select_option("soil_moisture")
        await find(".sensor-sheet summary").click()
        await verify_geometry()
        assert await find("[data-action=clear-binding]").count() >= 2
        await page.keyboard.press("Escape")
        await find("[data-metric=soil_moisture]").click()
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
        await click("souvenir")
        assert await find(".keepsake").evaluate("el=>el===el.getRootNode().activeElement")
        assert await find(".souvenir-history .buddy").count() >= 2
        assert await find(".archive-label").is_visible()
        assert "15,5 g" in await find(".archive-label").inner_text()
        await click("reuse-run")
        assert await find("[data-create-field=plant_name]").input_value()=="Minze"
        await page.keyboard.press("Escape")
        await click("open-run")
        assert await find(".back-button").get_attribute("data-screen") == "archive"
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
        await click("create-next")
        assert await find("[data-create-field=container]").input_value() == "Keramik"
        await click("create-next")
        await click("submit-create")
        await find(".dialog-layer").wait_for(state="detached")
        copied = app.state()["runs"][-1]
        assert copied["name"] == "Minze (2)"
        assert copied["stage_plan"] == app.state()["runs"][0]["stage_plan"]
        assert len(copied["stage_history"]) == 1
        assert not any(b["owner_id"] == copied["id"] for b in app.state()["sensor_bindings"])
        await click("open-create")
        assert await find(".create-body input:visible").count() == 1
        await sample_geometry(".create-modal footer .primary")
        await find("[data-create-field=plant_name]").fill("Testname")
        await find("[data-action=create-buddy]").last.click()
        await click("create-next")
        await find("[data-action=choose-start]").nth(1).click()
        await click("create-next")
        await verify_geometry()
        await click("create-back")
        await click("create-back")
        assert await find("[data-create-field=plant_name]").input_value() == "Testname"
        await find("[data-create-field=plant_name]").fill("")
        await find("[data-action=create-buddy]").last.click()
        await find("[data-part-key=strain-search] summary").click()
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
        assert app.state()["plants"][-1]["companion"] == 3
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
        await find("[data-action=set-journal-type][data-entry-type=water]").click()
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
        await app.execute("set_binding",dict(owner="tent",owner_id=first["tent_id"],metric_type="soil_moisture",
            entity_id="sensor.diesel_moisture",occurred_at=(now-timedelta(days=5)).isoformat()))
        await page.reload()
        await find(".climate").wait_for()
        await find(".mobile-nav .check-nav").click()
        await find("[data-tab=meters]").focus()
        await page.keyboard.press("ArrowRight")
        await find("[data-point-input=dry]").wait_for()
        if "--agent" in sys.argv:
            snapshot = await page.evaluate("window.testAgent.snapshot()")
            labels = {item.get("label") for item in snapshot}
            assert {"Zeltcheck", "Trocken", "Nass", "Mitte · optional", "Speichern"} <= labels
            await page.evaluate("""window.testAgent.act({steps:[{ref:"Trocken", action:"setValue", args:["0"]}]})""")
            assert await find("[data-point-input=dry]").input_value() == "0"
        else:
            await find("[data-point-input=dry]").fill("0")
        await find(".setup-modal ui-button button").click()
        await find(".status-banner").wait_for()
        assert app.state()["sensor_bindings"][-1]["calibration"] == {"unit":"%", "dry":0}
        storage.domain = PlantRunDomain.from_state(storage.commits[-1])
        await page.reload()
        await find(".climate").click()
        await find("[data-tab=probes]").click()
        assert await find("[data-point-input=dry]").input_value()=="0"
        await find("[data-point-input=wet]").fill("80")
        assert "65 / 100" in await find(".index-preview").inner_text()
        await find("[data-op=read][data-point=middle]").click()
        assert await find("[data-point-input=middle]").input_value()=="52"
        assert "50 / 100" in await find(".index-preview").inner_text()
        await find(".setup-modal ui-button button").click()
        await find(".status-banner").wait_for()
        assert app.state()["sensor_bindings"][-1]["calibration"]["middle"]==52
        await page.reload()
        await find(".climate").click()
        await find("[data-tab=probes]").click()
        assert await find("[data-point-input=middle]").input_value()=="52"
        await find("[data-probe-choice]").select_option(index=1)
        assert await find("[data-point-input=middle]").input_value()==""
        await find("[data-probe-choice]").select_option(index=0)
        assert await find("[data-point-input=middle]").input_value()=="52"
        await find("[data-point-input=wet]").fill("0")
        await find(".setup-modal ui-button button").click()
        await find(".dialog-error").wait_for()
        assert app.state()["sensor_bindings"][-1]["calibration"]["wet"]==80
        await page.goto("https://plantrun.test/tests/frontend_harness.html?photo=1")
        await find(".journal-drawer").wait_for()
        assert await find("#journal-title").inner_text()=="Foto hinzufügen"
        assert "photo=" not in page.url
        await page.goto("https://plantrun.test/tests/frontend_harness.html?week="+now.date().isoformat())
        await find(".week-letter").wait_for()
        assert "week=" not in page.url
        await check_long_content(page)
        assert not errors, errors
        print("PASS: layouts, quick entry, undo, reload, follow-up, editing, history, stages, archive, creation, calibration")
        await browser.close()


if __name__ == "__main__":
    asyncio.run(check())
