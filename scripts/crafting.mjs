import { criticalCraftingEnabled } from './settings.mjs';
import { MODULE_ID } from './constants.mjs';

// PF2e's own paid crafting card provides two buttons, one of which already
// deducts exactly half of Coins.fromPrice(item.price, quantity) AND creates the item.
// Keep that native payment path and its permission/coin checks; never debit coins ourselves.
// Match the known PF2e crafting card markup only, and fail closed on unknown markup.
const CRAFT_CARD = /<div\b(?=[^>]*\bdata-crafting-result=)[^>]*>[\s\S]*?<div\b[^>]*class="card-buttons"[^>]*>[\s\S]*?<\/div>\s*<\/div>/gi;
const MATERIAL_BUTTON = /<button\b(?=[^>]*\bdata-action="pay-crafting-costs")(?=[^>]*\bclass="materials")[^>]*>[\s\S]*?<\/button>/i;
const FULL_BUTTON = /<button\b(?=[^>]*\bdata-action="pay-crafting-costs")(?=[^>]*\bclass="full")[^>]*>[\s\S]*?<\/button>/i;

export function criticalCraftingFlavor(flavor, context, enabled) {
  if (!enabled || context?.outcome !== 'criticalSuccess' ||
      !context.options?.includes('action:craft') || typeof flavor !== 'string') return flavor;
  return flavor.replace(CRAFT_CARD,card=>{
    if (card.includes('data-gestalt-half-price') || !MATERIAL_BUTTON.test(card) || !FULL_BUTTON.test(card)) return card;
    // The two paragraphs are PF2e's daily discount and additional days estimates.
    // They no longer apply: the material minimum is already the final price.
    const updated=card.replace(/<p>\s*<strong>[\s\S]*?<\/p>/gi,'')
      .replace(FULL_BUTTON,'')
      .replace(MATERIAL_BUTTON,button=>button.replace(/^(<button\b[^>]*>)/i,'$1Complete at half price — '));
    return updated.replace('<hr>','<hr><p data-gestalt-half-price="true"><strong>Homebrew: Critical Crafting Success</strong> — The materials payment completes this craft at 50% of the listed price, with no additional crafting days.</p>');
  });
}

export function registerCraftingHooks() {
  Hooks.on('preCreateChatMessage',(message,data)=>{
    if (!criticalCraftingEnabled() || game.settings.get(MODULE_ID, "advancedCrafting") === true) return;
    const flavor=message.flavor ?? data.flavor;
    const context=message.flags?.pf2e?.context ?? data.flags?.pf2e?.context;
    const updated=criticalCraftingFlavor(flavor,context,true);
    if (updated!==flavor) message.updateSource({flavor:updated});
  });
}
