import {registerDowntime,openDowntime,newSchedule} from './downtime.mjs';
import {registerActiveWorkshop} from './active-workshop.mjs';
import {registerMods} from './modifications.mjs';
import {syncGuide,openGuide} from './handbook.mjs';
import {openLauncher,registerLauncher} from './launcher.mjs';
import {openWorkshops,registerWorkshopHooks} from './workshops.mjs';
import { registerCreditHooks } from './credit.mjs';
import { registerSalvageHooks } from './salvage.mjs';
import { learnFormula, reviewStudy, registerAdvancedCraftingHooks, openAdvancedCrafting, importHomebrewCatalog } from './advanced-crafting.mjs';
import { registerCraftingHooks } from './crafting.mjs';
import { registerCompanionTraits, registerCompanionModifiers, registerCompanionHooks, migrateCompanionTraits } from './companions.mjs';
import { registerActorOptions } from './actor-options.mjs';
import { registerPathmuncherHooks, installPathmuncherBridge, pathmuncherStatus } from './pathmuncher.mjs';
import { registerRelics, registerRelicHooks, openRelics, syncRelics, relicCatalog } from './relics.mjs';
import { registerParagonHooks, openSkillParagon, syncSkillParagon } from "./skill-paragon.mjs";
import { MODULE_ID } from "./constants.mjs";
import { registerSettings, setRuntimeReady } from "./settings.mjs";
import { registerCoexistence, onDeleteClassItem, armSecondClass, clearArm } from "./coexist.mjs";
import { registerMerge } from "./merge.mjs";
import { registerLadders, buildSections } from "./ladders.mjs";
import { onUpdateActor, syncSecondaryClassFeatures } from "./features.mjs";
import { registerBoostRows, openSecondClassBoost } from "./boosts.mjs";
import { registerSheet, removeSecondClass } from "./sheet.mjs";
import { registerSkillCounter, tallyTrainedSkills } from "./skills.mjs";
import { registerMismatchWarning } from "./mismatch.mjs";
import { registerClassChoices } from "./class-choices.mjs";

const status = { ready: false, errors: [], target: "Foundry 14 / PF2e 8.7.0–8.7.2" };
Hooks.once("init", () => { registerSettings(); registerLauncher(); registerWorkshopHooks(); registerCompanionTraits(); });
Hooks.once("setup", () => {
  const fail = (message) => { status.errors.push(message); console.error(`${MODULE_ID} | ${message}`); };
  if (game.system.id !== "pf2e" || !["8.7.0", "8.7.1", "8.7.2"].includes(game.system.version) || Number(game.release.generation) !== 14) {
    fail("This release targets PF2e 8.7.0–8.7.2 on Foundry 14. Patches were not enabled.");
    return;
  }
  registerDowntime();
  registerCreditHooks();
  registerSalvageHooks({learnFormula,reviewStudy});
  if (!game.modules.get("lib-wrapper")?.active) { fail("Install and enable libWrapper."); return; }
  if (game.modules.get("pf2e-dual-class-items")?.active) {
    fail("Disable Dual Class Items (PF2e) before enabling this fork. Both patch the same methods."); return;
  }
  const patched = [registerCoexistence(), registerMerge(), registerLadders(), registerClassChoices(), registerActorOptions(), registerRelics(), registerCompanionModifiers()];
  if (patched.some((ok) => !ok)) {
    libWrapper.unregister_all(MODULE_ID);
    fail("A required system method could not be patched. All registered patches were removed."); return;
  }
  setRuntimeReady(true);
  registerCompanionTraits();
  registerCompanionHooks();
  registerMods();
  registerActiveWorkshop();
  registerCraftingHooks();
  registerAdvancedCraftingHooks();
  registerBoostRows();
  registerSheet();
  registerSkillCounter();
  registerMismatchWarning();
  registerParagonHooks();
  registerRelicHooks();
  registerPathmuncherHooks();
  Hooks.on("deleteItem", onDeleteClassItem);
  Hooks.on("updateActor", onUpdateActor);
  status.ready = true;
});
Hooks.once("ready", () => {
  if(status.ready) registerCompanionTraits();
  game.modules.get(MODULE_ID).api = {
    openWorkshops,openGuide,openLauncher,openDowntime,newSchedule,
    migrateCompanionTraits: () => { if(status.ready) return migrateCompanionTraits(); },
    openAdvancedCrafting: actor => { if(status.ready) return openAdvancedCrafting(actor); },
    importHomebrewCatalog: () => { if(status.ready) return importHomebrewCatalog(); },
    openSecondClassBoost, openRelics, syncRelics, relicCatalog, installPathmuncherBridge,
    armSecondClass, clearArm, buildSections, syncSecondaryClassFeatures,
    tallyTrainedSkills, removeSecondClass, openSkillParagon, syncSkillParagon,
    diagnose(actor) {
      return {
        ...JSON.parse(JSON.stringify(status)), foundry: game.version, pf2e: game.system.version,
        enabled: game.settings.get(MODULE_ID, "moduleEnabled"),
        pathmuncher: {...pathmuncherStatus},
        ancestryParagon: game.settings.get(MODULE_ID, "ancestryParagon"),
        skillParagon: game.settings.get(MODULE_ID, "skillParagon"),
        companionItems: game.settings.get(MODULE_ID, "companionItems"),
        bardingRunes: game.settings.get(MODULE_ID, "bardingRunes"),
        advancedCrafting: game.settings.get(MODULE_ID, "advancedCrafting"),
        criticalCrafting: game.settings.get(MODULE_ID, "criticalCrafting"),
        actor: actor ? {
          level: actor.level,
          classes: actor.itemTypes.class.map((c) => ({ id: c.id, slug: c.slug, key: c.system.keyAbility.selected })),
          extraClasses: actor.getFlag(MODULE_ID, "extraClasses"),
          classHP: actor.system.attributes.classhp,
          classDCs: actor.system.proficiencies.classDCs,
          featureCount: actor.itemTypes.feat.filter((f) => f.category === "classfeature").length
        } : null
      };
    }
  };
  syncGuide().catch(error=>ui.notifications.warn('PF2E Homebrew Rules handbook: '+error.message));
  for (const error of status.errors) ui.notifications.error(error, { permanent: true });
  if (status.ready && game.user.isGM) ui.notifications.info("PF2E Homebrew Rules loaded. Variant toggles are in module settings; test new options on a copied character.");
});
