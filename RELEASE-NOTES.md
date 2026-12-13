# PF2E Homebrew Rules 1.1.1

Fix native Companion trait persistence on weapons, including Handwraps of Mighty Blows, by extending both validation dictionaries. Add/remove the trait using the normal item trait selector; retire the checkbox UI. Legacy checkbox flags remain effective until an explicit native edit or GM migration (`await game.modules.get('pf2e-gestalt').api.migrateCompanionTraits()`).

## Included from 1.1.0

Optional Advanced Crafting ledger and independent sub-options for research, quality, Inventor, salvage, workshops, additional work, and Homebrew Items and Tools. Critical success halves the proficiency- and time-adjusted crafting price, down to 25% retail. GM-managed projects use native Crafting checks and coin/inventory handling. Generic equipment catalog is imported into World Items on request. Existing ID and manifest retained. Live Foundry validation pending; some effects and resale remain manual. Test in a copied world.
