import { SYSTEM_TYPES } from "../constants/constants.mjs";
import { LoggerEd } from "../logging/logger.mjs";

const logger = LoggerEd.getInstance();

// region ED-ID index
// The cache is per pack instance: a replaced compendium is a new object and never gets the old index.

/**
 * @typedef EdidIndexEntry
 * @property {string} uuid - UUID of the indexed item.
 * @property {string} type - Item type of the indexed item.
 */

/**
 * The EDID index of one pack: for each EDID, its entries in the order of the pack's index.
 * @typedef PackEdidIndex
 * @property {number} size - Size of `pack.index` when this was built, a secondary check for changes we did not hear about.
 * @property {Map<string, EdidIndexEntry[]>} byEdid - Entries by EDID.
 */

/** @type {WeakMap<CompendiumCollection, Promise<PackEdidIndex>>} Pack instance to its EDID index. */
let packIndexes = new WeakMap();

/**
 * Build the EDID index of one pack.
 * @param {CompendiumCollection} pack  The pack to index.
 * @returns {Promise<PackEdidIndex>}   The EDID index of the pack.
 */
async function buildPackIndex( pack ) {
  const index = await pack.getIndex( { fields: [ "system.edid" ] } );
  const byEdid = new Map();
  for ( const entry of index.values() ) {
    const edid = entry.system?.edid;
    if ( !edid ) continue;
    const entries = byEdid.get( edid );
    const indexEntry = { uuid: entry.uuid, type: entry.type };
    if ( entries ) entries.push( indexEntry );
    else byEdid.set( edid, [ indexEntry ] );
  }
  return { size: pack.index.size, byEdid };
}

/**
 * Start building the index of a pack and cache the promise. A failed build removes itself from the cache.
 * @param {CompendiumCollection} pack  The pack to index.
 * @returns {Promise<PackEdidIndex>}   The pending EDID index of the pack.
 */
function startBuild( pack ) {
  const promise = buildPackIndex( pack ).catch( ( error ) => {
    if ( packIndexes.get( pack ) === promise ) packIndexes.delete( pack );
    throw error;
  } );
  packIndexes.set( pack, promise );
  return promise;
}

/**
 * Get the (cached) EDID index of a pack.
 * @param {CompendiumCollection} pack     The pack.
 * @returns {Promise<PackEdidIndex|null>} The index, or `null` if it could not be built.
 */
async function getPackIndex( pack ) {
  try {
    let promise = packIndexes.get( pack ) ?? startBuild( pack );
    const cached = await promise;
    if ( cached.size === pack.index.size ) return cached;
    // stale: drop it (unless someone else already replaced it) and rebuild once
    if ( packIndexes.get( pack ) === promise ) packIndexes.delete( pack );
    promise = packIndexes.get( pack ) ?? startBuild( pack );
    return await promise;
  } catch ( error ) {
    logger.error( `ED4E: could not read the EDID index of pack ${ pack.collection }`, error );
    return null;
  }
}

/**
 * UUIDs of all items with the given EDID that the current user can observe, world items first, then packs.
 * @param {string} edid                   The EDID to look for.
 * @param {string} [type]                 Optionally restrict the search to one item type.
 * @returns {Promise<string[]>}           The UUIDs, in the documented order.
 */
export async function getGlobalItemUuidsByEdid( edid, type ) {
  if ( type && !game.documentTypes.Item.includes( type ) ) {
    logger.error( `ED4E: Invalid item type: ${ type }` );
    return [];
  }

  const worldUuids = game.items
    .filter( item =>
      ( !type || item.type === type )
      && item.system?.edid === edid
      && item.testUserPermission( game.user, "OBSERVER" )
    )
    .map( item => item.uuid );

  const packs = game.packs.filter( pack => pack.documentName === "Item" );
  const packUuids = await Promise.all( packs.map( async pack => {
    if ( !pack.testUserPermission( game.user, "OBSERVER" ) ) return [];
    const packIndex = await getPackIndex( pack );
    const entries = packIndex?.byEdid.get( edid ) ?? [];
    return entries
      .filter( entry => !type || entry.type === type )
      .map( entry => entry.uuid );
  } ) );

  return [ ...worldUuids, ...packUuids.flat() ];
}

/**
 * Drops the cached index of one pack, or of all packs if no collection key is given.
 * @param {string} [packCollection]  Collection key of the pack, e.g. `"world.my-pack"`.
 */
export function invalidateEdidIndex( packCollection ) {
  if ( !packCollection ) {
    packIndexes = new WeakMap();
    return;
  }
  const pack = game.packs.get( packCollection );
  if ( pack ) packIndexes.delete( pack );
}

// endregion

/**
 * Adapted from ({@link https://gitlab.com/peginc/swade/-/wikis/Savage-Worlds-ID|SWADE system}).
 * Returns an array of items that match a given EDID and optionally an item type.
 * Searched documents are world and compendium items.
 * @param {string} edid                    The EDID of the item(s) which you want to retrieve
 * @param {string} type                    Optionally, a type name to restrict the search
 * @returns {Promise<Item[]>}              An array containing the found items, empty if none were found.
 */
export async function getGlobalItemsByEdid( edid, type ) {
  const uuids = await getGlobalItemUuidsByEdid( edid, type );
  return Promise.all( uuids.map( uuid => fromUuid( uuid ) ) );
}

/**
 * Adapted from ({@link https://gitlab.com/peginc/swade/-/wikis/Savage-Worlds-ID|SWADE system}).
 * Fetch an item that matches a given EDID and optionally an item type.
 * Searched documents are world and compendium items.
 * @param {string} edid                  The EDID of the item(s) which you want to retrieve
 * @param {string} type                  Optionally, a type name to restrict the search
 * @returns {Promise<Item|undefined>}    The matching item, or undefined if none was found.
 */
export async function getSingleGlobalItemByEdid( edid, type ) {
  const uuids = await getGlobalItemUuidsByEdid( edid, type );
  for ( const uuid of uuids ) {
    const item = await fromUuid( uuid );
    if ( item ) return item;
  }
  return undefined;
}

/**
 * Search all documents in the game, including world and packs, according to the
 * given constraints and return them in an array.
 *
 * Example usage:
 * ```
 * await ed4e.utils.getAllDocuments(
 * "Item",
 * SYSTEM_TYPES.Item.spell,
 * false,
 * ["system.level", "system.tier"],
 * x => ( x.system.level > 3 ) && ( x.system.binding === true )
 * )
 * ```
 * @param {string} documentName           The type of document that is searched
 *                                        for. One of `game.documentTypes` keys.
 * @param {string} documentType           The subtype for the chosen document
 *                                        type. One of the appropriate
 *                                        `game.documentTypes` values.
 * @param {boolean} asUuid                If `true`, return the found documents
 *                                        as just their UUIDs. Otherwise, the
 *                                        full documents are returned.
 * @param {DOCUMENT_OWNERSHIP_LEVELS} minOwnerRole The minimal ownership role
 *                                        the current user needs to get any
 *                                        document.
 * @param {[string]} filterFields         An array of document property keys that
 *                                        are used in the `predicate` function.
 *                                        Must contain all used keys.
 * @param {Function} predicateFunction    A function that can be used for
 *                                        pre-filtering the searched documents.
 *                                        Must be a function that takes one
 *                                        parameter, either the document (for
 *                                        world documents) or index (for packs).
 *                                        It must return `true` if the item
 *                                        should be kept, or `false` for it to
 *                                        be discarded.
 * @returns {Promise<[Document|string]>}   A promise that resolves to an array of
 *                                        either {@link Document}s or UUID
 *                                        strings of the found documents. Empty
 *                                        if no documents are found.
 */
// eslint-disable-next-line max-params
export async function getAllDocuments(
  documentName,
  documentType,
  asUuid = true,
  minOwnerRole = "OBSERVER",
  filterFields = [],
  predicateFunction
) {

  // Input checks

  const docTypes = game.documentTypes;

  if (
    !( documentName in docTypes )
    || ( documentType && !docTypes[documentName].includes( documentType ) )
  ) {
    logger.error(
      `ED4E: Invalid documentName or documentType: ${ documentName }, ${ documentType }`
    );
    return [];
  }

  const predicate = predicateFunction ?? ( () => true );  // no filtering, take all items

  // Search documents

  const worldCollection = game.collections.get( documentName );
  const packs = game.packs.filter( p => p.documentName === documentName );

  const documents = worldCollection.filter(
    d =>
      ( !documentType || d.type === documentType )
      && d.testUserPermission( game.user, minOwnerRole )
  );
  const indices = await Promise.all(
    packs.map( async pack => {
      if ( !pack.testUserPermission( game.user, minOwnerRole ) ) return [];
      const idx = await pack.getIndex( { fields: filterFields } );
      return Array.from( idx.values() ).filter( i => i.type === documentType );
    } )
  ).then( p => p.flat() );

  const allDocuments = [ ...documents, ...indices ].filter( predicate );

  return asUuid
    ? allDocuments.map( doc => doc.uuid )
    : Promise.all( allDocuments.map( doc => fromUuid( doc.uuid ) ) );

}

/**
 * Check whether the provided system type is valid for the given document type,
 * or in general if no document type is provided.
 * @param {string} systemType The system type to check.
 * @param {string} [documentType] The document type to check against.
 * @returns {boolean} True if the system type is valid, false otherwise.
 */
export function isValidSystemType( systemType, documentType ) {
  if ( documentType && !Object.keys( SYSTEM_TYPES ).includes( documentType ) ) return false;

  const validTypes = documentType
    ? Object.values( SYSTEM_TYPES[documentType] )
    : Object.values( SYSTEM_TYPES ).map(
      types => Object.values( types )
    ).flat();

  return validTypes.includes( systemType );
}

/**
 * Create a unique id for a status condition.
 * @param {string} status     The primary status.
 * @returns {string}          A unique 16-character id.
 */
export function createStaticStatusId( status ) {
  if ( status.length >= 16 ) return status.substring( 0, 16 );
  return status.padEnd( 16, "0" );
}

/**
 * Prepares the object to add a {@link _del} to each of its keys, marking them for deletion.
 * @param {object} obj - The object whose keys are to be deleted.
 * @returns {object} A new object with values set to {@link _del}.
 */
export function prepareKeysForDeletion( obj ) {
  const renamedObj = {};
  for ( let key in obj ) {
    if ( obj.hasOwnProperty( key ) ) {
      renamedObj[ key ] = _del;
    }
  }
  return renamedObj;
}