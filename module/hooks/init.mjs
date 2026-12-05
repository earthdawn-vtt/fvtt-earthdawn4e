// Import configuration
import * as config from "../config/_module.mjs";
import * as SOCKETS from "../config/sockets.mjs";
import * as STATUSES from "../config/statuses.mjs";
import ED4E_CONSTANTS from "../constants/_module.mjs";
import  "../tours/ed-tours.mjs";
import registerHandlebarHelpers from "../helpers/handlebars.mjs";
import { partials } from "../config/handlebars.mjs";


// Import submodules
import * as applications from "../applications/_module.mjs";
import * as canvas from "../canvas/_module.mjs";
import * as data from "../data/_module.mjs";
import * as dice from "../dice/_module.mjs";
import * as documents from "../documents/_module.mjs";
import * as enrichers from "../helpers/enrichers.mjs";

import { createStaticStatusId, invalidateEdidIndex } from "../helpers/document.mjs";
import { LoggerEd } from "../logging/logger.mjs";
import { SYSTEM_ID } from "../constants/constants.mjs";

const { DocumentSheetConfig } = foundry.applications.apps;
const { ActiveEffectConfig, CombatantConfig } = foundry.applications.sheets;
const { Actors, Items, Journal, Scenes } = foundry.documents.collections;

const logger = LoggerEd.getInstance();

/**
 *
 */
function setupDocumentClasses() {
  for ( const DocumentClass of Object.values( documents ) ) {
    if ( !foundry.utils.isSubclass( DocumentClass, foundry.abstract.Document ) ) continue;
    CONFIG[DocumentClass.documentName].documentClass = DocumentClass;
  }
}

/**
 *
 */
function setupCollections() {
  CONFIG.User.collection = documents.collections.UsersEd;
}

/**
 *
 */
function setupUI() {
  CONFIG.ui.combat = applications.combat.CombatTrackerEd;
}

/**
 *
 */
function setupCanvas() {
  CONFIG.Token.objectClass = canvas.TokenEd;
  CONFIG.Token.hudClass = applications.hud.TokenHUDEd;
  CONFIG.Combat.fallbackTurnMarker = "systems/ed4e/assets/foundry/pause.png";
}

/**
 *
 */
function setupStatusEffects() {
  // delete Foundry's default effects (for some reason this is a Proxy...)
  CONFIG.statusEffects.length = 0;
  // then assign our custom status effects
  for ( const statusEffect of STATUSES.statusEffects ) {
    CONFIG.statusEffects[ statusEffect.id ] = {
      _id: createStaticStatusId( statusEffect.id ),
      ...statusEffect,
    };
  }

  Object.assign( CONFIG.specialStatusEffects, STATUSES.specialStatusEffects );
}

/**
 *
 */
function setupDataModels() {
  for ( const [ doc, models ] of Object.entries( data ) ) {
    if ( !CONST.ALL_DOCUMENT_TYPES.includes( doc ) ) continue;
    for ( const ModelClass of Object.values( models ) ) {
      if ( ModelClass.metadata?.type ) CONFIG[doc].dataModels[ModelClass.metadata.type] = ModelClass;
      if ( ModelClass.metadata?.icon ) CONFIG[doc].typeIcons[ModelClass.metadata.type] = ModelClass.metadata.icon;
    }
  }
}

/**
 *
 */
function setupQueries() {
  Object.assign( CONFIG.queries, SOCKETS.queries );
}

/**
 *
 */
function setupRolls() {
  CONFIG.Dice.rolls.splice( 0, 0, dice.EdRoll );
}

/**
 *
 */
function setupTextEditor() {
  enrichers.registerCustomEnrichers();
}

/**
 *
 */
function registerSheetApps() {
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEd, {
    makeDefault: true
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdCharacter, {
    types:       [ data.actor.PcData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdCharacter"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdNpc, {
    types:       [ data.actor.NpcData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdNpc"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdGroup, {
    types:       [ data.actor.GroupData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdGroup"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdVehicle, {
    types:       [ data.actor.VehicleData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdVehicle"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdLoot, {
    types:       [ data.actor.LootData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdLoot"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdTrap, {
    types:       [ data.actor.TrapData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdTrap"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdCreature, {
    types:       [ data.actor.CreatureData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdCreature"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdSpirit, {
    types:       [ data.actor.SpiritData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdSpirit"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdDragon, {
    types:       [ data.actor.DragonData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdDragon"
  } );
  Actors.registerSheet( "earthdawn4e", applications.actor.ActorSheetEdHorror, {
    types:       [ data.actor.HorrorData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.actorSheetEdHorror"
  } );

  DocumentSheetConfig.unregisterSheet( ActiveEffect, "core", ActiveEffectConfig );
  DocumentSheetConfig.registerSheet(
    ActiveEffect,
    "earthdawn4e",
    applications.effect.EarthdawnActiveEffectSheet,
    {
      makeDefault: true,
      label:       "ED.Documents.activeEffectSheetEd"
    }
  );

  DocumentSheetConfig.unregisterSheet( Combatant, "core", CombatantConfig );
  DocumentSheetConfig.registerSheet(
    Combatant,
    "earthdawn4e",
    applications.combat.CombatantConfigEd,
    { makeDefault: true }
  );

  Items.registerSheet( "earthdawn4e", applications.item.ItemSheetEd, {
    makeDefault: true,
    label:       "ED.Documents.itemSheetEd"
  } );
  Items.registerSheet( "earthdawn4e", applications.item.ClassItemSheetEd, {
    types:       [
      data.item.DisciplineData.metadata.type,
      data.item.QuestorData.metadata.type,
      data.item.PathData.metadata.type,
    ],
    makeDefault: true,
    label:       "ED.Documents.itemSheetEdClass"
  } );
  Items.registerSheet( "earthdawn4e", applications.item.PhysicalItemSheetEd, {
    types:       [
      data.item.ArmorData.metadata.type,
      data.item.EquipmentData.metadata.type,
      data.item.ShieldData.metadata.type,
      data.item.WeaponData.metadata.type,
    ],
    makeDefault: true,
    label:       "ED.Documents.itemSheetEdPhysical"
  } );
  Items.registerSheet( "earthdawn4e", applications.item.MaskItemSheetEd, {
    types:       [ data.item.MaskData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.itemSheetEdMask"
  } );
  Items.registerSheet( "earthdawn4e", applications.item.ThreadItemSheetEd, {
    types:       [ data.item.ThreadData.metadata.type ],
    makeDefault: true,
    label:       "ED.Documents.itemSheetEdThread"
  } );

  Journal.registerSheet( "earthdawn4e", applications.journal.JournalSheetEd, {
    makeDefault: true,
    label:       "ED.Documents.journalSheetEd"
  } );

  Scenes.unregisterSheet( "core", foundry.applications.sheets.SceneConfig );
  Scenes.registerSheet( "earthdawn4e", applications.scene.SceneConfigEd, {
    makeDefault: true,
    label:       "ED.Documents.sceneConfigEd"
  } );
}

/**
 *
 */
function setupHandlebars() {
  registerHandlebarHelpers();
  _preloadHandlebarsTemplates();
}

/**
 * Define a set of template paths to preload.
 * Preloaded templates are compiled and cached for fast access when rendering
 * @returns {Promise} The promise returned by the Foundry API's `loadTemplates`.
 */
async function _preloadHandlebarsTemplates() {
  const paths = {};
  for ( const path of partials ) {
    paths[path.replace( ".hbs", ".html" )] = path;
    paths[`ed4e.${path.split( "/" ).pop().replace( ".hbs", "" )}`] = path;
    paths[path] = path;
  }

  return foundry.applications.handlebars.loadTemplates( paths );
}

/**
 *
 */
function setupConfigConstants() {
  globalThis.ED4E_CONSTANTS = ED4E_CONSTANTS;
  CONFIG.ED4E = config.default;
}

/**
 * Index `system.edid` in every Item pack index, so EDID lookups need no extra database read
 * and the field is kept up to date when pack items change.
 */
function setupCompendiumIndexFields() {
  const fields = CONFIG.Item.compendiumIndexFields ??= [];
  if ( !fields.includes( "system.edid" ) ) fields.push( "system.edid" );
}

/**
 * Drop the cached EDID index of a pack when one of its items is created, deleted or changes its EDID or type.
 */
function setupEdidIndexInvalidation() {
  Hooks.on( "createItem", item => {
    if ( item.pack ) invalidateEdidIndex( item.pack );
  } );
  Hooks.on( "deleteItem", item => {
    if ( item.pack ) invalidateEdidIndex( item.pack );
  } );
  Hooks.on( "updateItem", ( item, changes ) => {
    if ( !item.pack ) return;
    const flat = foundry.utils.flattenObject( changes );
    if ( flat["system.edid"] !== undefined || flat.type !== undefined ) invalidateEdidIndex( item.pack );
  } );
}

/**
 *
 */
function setupActiveEffects() {
  CONFIG.ActiveEffect.phases = config.EFFECTS.eaeChangePhases;
}

/**
 *
 */
export default function () {
  Hooks.once( "init", () => {
    globalThis[ SYSTEM_ID ] = game[ SYSTEM_ID ] = Object.assign( game.system, globalThis[ SYSTEM_ID ] );
    logger.log( `Initializing the ${ SYSTEM_ID } Game System` );

    setupConfigConstants();
    setupDocumentClasses();
    setupCanvas();
    setupUI();
    setupCollections();
    setupQueries();
    setupRolls();
    setupTextEditor();
    setupActiveEffects();
    setupCompendiumIndexFields();
    setupEdidIndexInvalidation();
    setupStatusEffects();
    setupDataModels();
    registerSheetApps();
    setupHandlebars();

  } );
}
