import {attach,planAttachment,oldRune,repairRunes} from './attachments.mjs';
import { MODULE_ID } from './constants.mjs';
import { settingActive } from './settings.mjs';
import { registerLibWrapper } from './util.mjs';

const traits = (i) => i.system.traits?.value ?? [];
const tagged = (i, type) => i.system.traits?.otherTags?.includes(type + '-innovation-modification');
const adjustment = (i) => traits(i).includes('adjustment');
const contents = (i) => Array.from(i.subitems?.values() ?? []);
const slug = (i) => i.slug ?? i.system.slug;
const flags = (i) => ({ ...i.flags?.pf2e, ...i.flags?.system });
const locked = new Set();
const slots = [
  ['initial', 1],
  ['breakthrough', 7],
  ['revolutionary', 15],
];
const hosts = ['weapon', 'armor', 'shield'];
const canEdit = (i) =>
  i?.actor?.isOwner && i.isOwner && !i.pack && !i.parentItem && hosts.includes(i.type) && i.quantity === 1;
export function fits(host, part) {
  if (
    !part ||
    part === host ||
    part.actor !== host.actor ||
    part.parentItem ||
    !part.isOwner ||
    !(part.quantity >= 1) ||
    part.isIdentified === false
  )
    return false;
  if (!adjustment(part))
    return (
      !(host.type === 'shield' && contents(host).some(adjustment)) &&
      part.type === 'weapon' &&
      traits(part).some((t) => t.startsWith('attached')) &&
      host.acceptsSubitem?.(part) === true
    );
  if (contents(host).some(adjustment)) return false;
  const usage = part.system.usage?.value?.replace(/^(applied|attached|affixed)-to-/, '');
  if (host.type === 'armor') {
    if (host.system.category === 'unarmored' || host.system.baseItem === 'explorers-clothing') return false;
    if (slug(part) === 'armor-latches' && traits(host).includes('noisy')) return false;
    return usage === 'armor' || usage === host.system.category + '-armor';
  }
  if (host.type === 'shield')
    return (
      usage === 'shield' && !host.system.traits.integrated && !contents(host).some((i) => i.type === 'weapon')
    );
  return (
    host.type === 'weapon' &&
    (usage === 'weapon' ||
      (usage === 'melee-weapon' && host.isMelee) ||
      (usage === 'ranged-weapon' && host.isRanged) ||
      (!!usage && usage === host.system.group))
  );
}
export function innovation(host) {
  const a = host.actor;
  if (!['weapon', 'armor'].includes(host.type) || a.type !== 'character') return false;
  const f = flags(a);
  return (f.innovationId ?? f.trackedItems?.[host.type + 'Innovation']) === host.id;
}
const items = (h) => Array.from(h.actor.items.values());
const slotFeature = (h, key) =>
  items(h).find((i) => i.type === 'feat' && slug(i) === (key === 'initial' ? h.type : key) + '-innovation');
const owned = (h) =>
  items(h).filter((i) => i.type === 'feat' && (tagged(i, h.type) || i.flags?.[MODULE_ID]?.modHost === h.id));
export function occupied(h, key) {
  const grant = flags(slotFeature(h, key) ?? {}).itemGrants?.[key + 'Modification']?.id;
  return (
    grant ||
    owned(h).some((i) => {
      const slot = i.flags?.[MODULE_ID]?.modSlot;
      return slot
        ? slot === key
        : !slots.some(
            ([tier]) => flags(slotFeature(h, tier) ?? {}).itemGrants?.[tier + 'Modification']?.id === i.id,
          ) && Number(i.system.level?.value) === slots.find((s) => s[0] === key)?.[1];
    }) ||
    (key === 'initial' && h.system.category === 'advanced')
  );
}
export async function choices(h, key) {
  const level = slots.find((s) => s[0] === key)?.[1],
    feature = slotFeature(h, key);
  if (!feature || !innovation(h) || !(h.actor.level >= level) || occupied(h, key)) return [];
  const rule = feature.system.rules.find((r) => r.key === 'ChoiceSet' && r.flag === key + 'Modification');
  if (!rule) return [];
  const pack = game.packs.get('pf2e.classfeatures');
  const index = await pack.getIndex({
    fields: ['system.traits.otherTags', 'system.slug', 'system.level.value'],
  });
  const options = new Set([
    ...h.actor.getRollOptions(),
    ...h.getRollOptions(h.type + '-innovation'),
    'feature:' + h.type + '-innovation',
  ]);
  const existing = owned(h);
  if (rule.predicate?.length && !new game.pf2e.Predicate(...rule.predicate).test(options)) return [];
  const valid = (p) => new game.pf2e.Predicate(...p).test(options);
  return Array.from(index.values())
    .filter((i) => {
      if (
        !tagged(i, h.type) ||
        i.system.level.value > level ||
        i.system.slug === 'advanced-design' ||
        i.name === 'Advanced Design' ||
        existing.some((j) => (i.system.slug && slug(j) === i.system.slug) || j.name === i.name)
      )
        return false;
      if (Array.isArray(rule.choices)) {
        const choice = rule.choices.find((c) =>
          [
            i.uuid,
            'Compendium.pf2e.classfeatures.Item.' + i._id,
            'Compendium.pf2e.classfeatures.Item.' + i.name,
          ].includes(c.value),
        );
        return !!choice && valid(choice.predicate ?? []);
      }
      if (!rule.choices?.filter) return false;
      return new game.pf2e.Predicate(...rule.choices.filter).test(
        new Set([
          ...options,
          'item:level:' + i.system.level.value,
          'item:type:feature',
          'item:trait:inventor',
          ...i.system.traits.otherTags.map((t) => 'item:tag:' + t),
        ]),
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function change(h, fn) {
  const actor = h.actor;
  if (locked.has(actor)) return;
  locked.add(actor);
  try {
    const live = actor.items.get(h.id);
    if (!canEdit(live)) throw Error('Reopen the item sheet and check ownership and stack size.');
    await fn(live);
    actor.items.get(h.id)?.sheet.render(false);
  } finally {
    locked.delete(actor);
  }
}
const escape = (s) => foundry.utils.escapeHTML(String(s));
const confirm = (title, description) =>
  foundry.applications.api.DialogV2.confirm({
    window: { title },
    content: '<p>' + escape(description) + '</p>',
    rejectClose: false,
  });
const parts = (h) =>
  contents(h).filter(
    (i) => adjustment(i) || (i.type === 'weapon' && traits(i).some((t) => t.startsWith('attached'))),
  );
function button(parent, label, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    b.disabled = true;
    try {
      await fn();
    } catch (err) {
      ui.notifications.error(err.message);
    } finally {
      b.disabled = false;
    }
  };
  parent.append(b);
}
function row(parent, label) {
  const div = document.createElement('div'),
    span = document.createElement('span');
  span.textContent = label;
  div.append(span);
  parent.append(div);
  return div;
}
function picker(parent, list, apply) {
  const select = document.createElement('select');
  for (const i of list)
    select.add(
      Object.assign(document.createElement('option'), { textContent: i.name, value: i.id ?? i._id }),
    );
  select.setAttribute('aria-label', 'Available modifications');
  parent.append(select);
  button(parent, 'Install', () => apply(select.value));
}
function equipment(panel, h) {
  for (const part of parts(h)) {
    const line = row(panel, part.name);
    button(line, 'View', () => part.sheet.render(true));
    button(line, 'Remove', async () => {
      if (
        !(await confirm(
          'Remove modification',
          'Return ' + part.name + ' to inventory? Check removal time and tools first.',
        ))
      )
        return;
      await change(h, async (live) => {
        const p = parts(live).find((i) => i.id === part.id);
        if (!p) throw Error('Attachment changed.');
        await p.detach({ skipConfirm: true });
      });
    });
  }
  const available = items(h).filter((i) => fits(h, i));
  if (!available.length) {
    row(panel, 'No compatible adjustments or attachments in inventory.');
    return;
  }
  picker(row(panel, 'Equipment'), available, (id) => attachGear(h, id));
}
async function inventor(panel, h) {
  for (const feat of owned(h)) {
    const line = row(panel, feat.name);
    button(line, 'View', () => feat.sheet.render(true));
    if (feat.flags?.[MODULE_ID]?.modHost === h.id && !flags(feat).grantedBy)
      button(line, 'Remove', async () => {
        if (
          !(await confirm(
            'Remove modification',
            'Remove ' + feat.name + ' and its effects? Resolve Reconfigure or retraining first.',
          ))
        )
          return;
        await change(h, async (live) => {
          const current = live.actor.items.get(feat.id);
          if (current?.flags?.[MODULE_ID]?.modHost !== live.id || flags(current).grantedBy)
            throw Error('Feature changed.');
          await current.delete();
        });
      });
  }
  for (const [key, level] of slots) {
    const label = key[0].toUpperCase() + key.slice(1);
    if (h.actor.level < level) {
      row(panel, label + ' · level ' + level);
      continue;
    }
    if (occupied(h, key)) {
      row(panel, label + ' · filled');
      continue;
    }
    const list = await choices(h, key);
    if (!list.length) {
      row(panel, label + ' · no eligible choices');
      continue;
    }
    picker(row(panel, label), list, (id) => addFeature(h, key, id));
  }
}
export async function renderMods(sheet, element) {
  const h = sheet.item ?? sheet.document;
  if (!canEdit(h) || sheet.isEditable === false) return;
  const gear = settingActive('itemModifications'),
    invent = settingActive('inventorModifications') && innovation(h);
  const components = settingActive('attachComponents');
  if (!gear && !invent && !components) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  const tab = root?.querySelector('.tab[data-tab="details"],section[data-tab="details"]');
  if (!tab || tab.querySelector('.hbr-mods')) return;
  const panel = document.createElement('fieldset');
  panel.className = 'hbr-mods';
  panel.innerHTML = '<legend>Modifications</legend><p>Drop a modification here or choose one below.</p>';
  tab.prepend(panel);
  if (gear || invent) bindDrops(panel, h.actor, h);
  else panel.innerHTML = '<legend>Runes and ingots</legend>';
  if (gear) equipment(panel, h);
  if (invent) {
    row(panel, 'Inventor innovation');
    await inventor(panel, h);
  }
  if (components) {
    if (items(h).some(oldRune)) {
      button(panel, 'Repair salvaged runes', async () => {
        if (!await confirm('Repair salvaged runes', 'Convert this character’s original placeholder runes to PF2e Equipment entries? Quantities and containers stay the same.')) return;
        const count = await repairRunes(h.actor);
        ui.notifications.info('Updated ' + count + ' rune stacks.');
        sheet.render(false);
      });
    }
    const data = await sheet.getData();
    const available = items(h).filter(i => planAttachment(h, i, data));
    if (!available.length) {
      row(panel, 'No compatible runes or ingots for open slots. Check potency, grade and existing upgrades.');
      return;
    }
    const line = row(panel, 'Rune or ingot');
    const select = document.createElement('select');
    for (const i of available) select.add(Object.assign(document.createElement('option'), {
      textContent: i.name + ' × ' + i.quantity, value: i.id,
    }));
    line.append(select);
    button(line, 'Attach', async () => {
      const part = h.actor.items.get(select.value);
      if (part && await confirm('Attach component', 'Use one ' + part.name + ' on ' + h.name + '?')) {
        await attach(h, part.id, sheet);
        sheet.render(false);
      }
    });
  }
}
export function registerMods() {
  for (const hook of ['renderActorSheet', 'renderActorSheetPF2e', 'renderCharacterSheetPF2e'])
    Hooks.on(hook, (sheet, element) => {
      const root = element instanceof HTMLElement ? element : element?.[0],
        actor = sheet.actor ?? sheet.document;
      if (
        root &&
        actor?.isOwner &&
        sheet.isEditable !== false &&
        (settingActive('itemModifications') || settingActive('inventorModifications'))
      )
        bindDrops(root, actor);
    });
  for (const hook of ['renderItemSheetPF2e', 'renderItemSheet'])
    Hooks.on(hook, (s, e) => renderMods(s, e).catch((err) => ui.notifications.error(err.message)));
  if (settingActive('itemModifications'))
    registerLibWrapper(
      'CONFIG.PF2E.Item.documentClasses.armor.prototype.prepareBaseData',
      function (wrapped, ...args) {
        const result = wrapped(...args);
        if (
          this._source.system.subitems?.some(
            (i) =>
              i.system.slug === 'armor-latches' || i._stats?.compendiumSource?.endsWith('.HuC6uonXt6YXePjb'),
          ) &&
          !traits(this).includes('noisy')
        )
          this.system.traits.value.push('noisy');
        return result;
      },
      'WRAPPER',
    );
}

async function attachGear(h, id) {
  const item = h.actor.items.get(id);
  if (
    !(await confirm(
      'Install modification',
      'Attach one ' +
        item.name +
        ' to ' +
        h.name +
        '? Adjustments normally require 10 minutes and a repair kit. Check any special requirements.',
    ))
  )
    return;
  await change(h, async (live) => {
    const part = live.actor.items.get(id);
    if (!fits(live, part)) throw Error('This modification no longer fits.');
    if (!(await live.attach(part, { quantity: 1 }))) throw Error('Installation cancelled.');
  });
}

async function addFeature(h, key, id) {
  const feature = await game.packs.get('pf2e.classfeatures').getDocument(id);
  if (
    !(await confirm(
      'Install ' + key + ' modification',
      'Add ' +
        feature.name +
        ' as an Inventor class feature for ' +
        h.name +
        '? Resolve any required checks first.',
    ))
  )
    return;
  await change(h, async (live) => {
    if (!(await choices(live, key)).some((i) => i._id === id)) throw Error('The slot or feature changed.');
    const data = feature.toObject();
    delete data._id;
    data.flags ??= {};
    data.flags[MODULE_ID] = { modHost: live.id, modSlot: key };
    data._stats = { ...data._stats, compendiumSource: feature.uuid };
    const created = await live.actor.createEmbeddedDocuments('Item', [data]);
    if (!created.length) throw Error('Feature creation cancelled.');
  });
}

const bound = new WeakSet();
function bindDrops(root, actor, host) {
  if (bound.has(root)) return;
  bound.add(root);
  if (host) {
    root.addEventListener('dragover', (e) => {
      e.preventDefault();
      root.classList.add('hbr-hover');
    });
    root.addEventListener('dragleave', () => root.classList.remove('hbr-hover'));
  }
  root.addEventListener(
    'drop',
    (event) => {
      root.classList.remove('hbr-hover');
      const h =
        host ?? actor.items.get(event.target.closest('ul[data-item-list] li[data-item-id]')?.dataset.itemId);
      if (!canEdit(h)) return;
      let data;
      try {
        data = JSON.parse(event.dataTransfer.getData('text/plain'));
      } catch {
        return;
      }
      if (data?.type !== 'Item' || !data.uuid) return;
      const part = actor.items.get(data.uuid.split('.').at(-1));
      const local = part?.uuid === data.uuid;
      const gear = local && settingActive('itemModifications') && fits(h, part);
      const feature =
        settingActive('inventorModifications') &&
        innovation(h) &&
        ((local && part.type === 'feat' && tagged(part, h.type)) ||
          data.uuid.startsWith('Compendium.pf2e.classfeatures.Item.'));
      if (!host && !gear && !feature) return;
      event.preventDefault();
      // Let PF2e finish the inventory Sortable gesture. Other drops must not also import a feature.
      if (!data.fromInventory || host) event.stopImmediatePropagation();
      if (!gear && !feature)
        return ui.notifications.warn(
          'Use a compatible modification from this inventory or a matching Inventor class feature.',
        );
      const apply = async () => {
        if (gear) return attachGear(h, part.id);
        if (local) {
          ui.notifications.info('This feature is already linked through the character’s innovation.');
          return part.sheet.render(true);
        }
        const id = data.uuid.split('.').at(-1);
        for (const [key] of slots) {
          if ((await choices(h, key)).some((i) => i._id === id)) return addFeature(h, key, id);
        }
        ui.notifications.warn('No eligible open innovation slot for this feature.');
      };
      apply().catch((err) => ui.notifications.error(err.message));
    },
    true,
  );
}
