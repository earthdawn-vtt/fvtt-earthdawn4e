import NamegiverTemplate from "../actor/templates/namegiver.mjs";
import MappingField from "../fields/mapping-field.mjs";
import SparseDataModel from "../abstract/sparse-data-model.mjs";
import { SYSTEM_TYPES } from "../../constants/constants.mjs";
import * as ACTORS from "../../config/actors.mjs";
import * as LEGEND from "../../config/legend.mjs";
import { getAttributeStepFromValue } from "../../helpers/earthdawn.mjs";
import { sum } from "../../utils/math.mjs";
import { getSingleGlobalItemByEdid, prepareKeysForDeletion } from "../../helpers/document.mjs";
import { filterObject, mapObject } from "../../utils/object.mjs";
import { getSetting } from "../../helpers/settings.mjs";


/**
 * @import { CharacterGenerationSystemData } from "./_types.mjs";
 * @import { attributes } from "../../config/actors.mjs";
 */

/**
 * Class representing character generation data for initializing a character within the game.
 * Extends `SparseDataModel` and provides schema definitions, various static properties,
 * and helper methods for working with character attributes, abilities, spells, equipment, etc.
 */
export default class CharacterGenerationData extends SparseDataModel {

  // region Schema

  /** @inheritDoc */
  static defineSchema() {
    const fields = foundry.data.fields;
    return {

      name: new fields.StringField( {
        required: true,
        nullable: false,
        initial:  () => LEGEND.characterNames[
          Math.floor( Math.random() * LEGEND.characterNames.length )
        ],
      } ),

      // Namegiver
      namegiver: new fields.DocumentUUIDField( {
        required: true,
        nullable: true,
        initial:  null,
      } ),

      // Class
      isAdept: new fields.BooleanField( {
        required: true,
        nullable: false,
        initial:  true,
      } ),
      selectedClass: new fields.DocumentUUIDField( {
        required: true,
        nullable: true,
        initial:  null,
      } ),

      // Attributes
      attributes: new MappingField( new fields.SchemaField( {
        change: new fields.NumberField( {
          required: true,
          nullable: false,
          initial:  0,
          min:      this.minAttributeModifier,
          max:      this.maxAttributeModifier,
          step:     1,
          integer:  true,
        } ),
        cost: new fields.NumberField( {
          required: true,
          nullable: false,
          initial:  0,
          min:      -2,
          max:      15,
          integer:  true,
        } ),
      } ), {
        initialKeys:     ACTORS.attributes,
        initialKeysOnly: true,
      } ),

      // Abilities
      abilities: new MappingField(
        new MappingField(
          new fields.NumberField( {
            required: true,
            initial:  0,
            min:      0,
            max:      getSetting( "charGenMaxRank" ),
            integer:  true,
          } ),
          {
            required:        true,
            initialKeys:     [],
            initialKeysOnly: false,
          }
        ), {
          required:        true,
          initialKeysOnly: true,
          initialKeys:     [ "optional", "class", "free", "special", "artisan", "knowledge", "general", "language", "namegiver" ],
        } ),
      availableRanks: new fields.SchemaField( {
        talent: new fields.NumberField( {
          required: true,
          initial:  LEGEND.availableRanks.talent,
          min:      0,
          max:      LEGEND.availableRanks.talent,
          step:     1,
        } ),
        devotion: new fields.NumberField( {
          required: true,
          initial:  LEGEND.availableRanks.devotion,
          min:      0,
          max:      LEGEND.availableRanks.devotion,
          step:     1,
        } ),
        knowledge: new fields.NumberField( {
          required: true,
          initial:  LEGEND.availableRanks.knowledge,
          min:      0,
          max:      LEGEND.availableRanks.knowledge,
          step:     1,
        } ),
        artisan: new fields.NumberField( {
          required: true,
          initial:  LEGEND.availableRanks.artisan,
          min:      0,
          max:      LEGEND.availableRanks.artisan,
          step:     1,
        } ),
        general: new fields.NumberField( {
          required: true,
          initial:  LEGEND.availableRanks.general,
          min:      0,
          max:      LEGEND.availableRanks.general,
          step:     1,
        } ),
        speak: new fields.NumberField( {
          required: true,
          initial:  LEGEND.availableRanks.speak,
          min:      0,
          max:      LEGEND.availableRanks.speak,
          step:     1,
        } ),
        readWrite: new fields.NumberField( {
          required: true,
          initial:  LEGEND.availableRanks.speak,
          min:      0,
          max:      LEGEND.availableRanks.speak,
          step:     1,
        } ),
      }, {
        required: true,
      } ),

      // Spells
      spells: new fields.SetField( new fields.DocumentUUIDField() ),

      // Languages
      languages: new fields.SchemaField( {
        speak:     NamegiverTemplate.getLanguageDataField(),
        readWrite: NamegiverTemplate.getLanguageDataField(),
      } ),

      // equipment
      equipment: new fields.SetField( new fields.DocumentUUIDField() ),
    };
  }

  // endregion

  //  region Static Properties

  /** @inheritdoc */
  static LOCALIZATION_PREFIXES = [
    ...super.LOCALIZATION_PREFIXES,
    "ED.Data.Other.CharacterGeneration",
  ];

  static minAttributeModifier = -2;

  static maxAttributeModifier = 8;

  static minAbilityRank = 0;

  // endregion

  // region Getters

  /**
   * Get the namegiver document.
   * @type {Promise<ItemEd|null>}
   */
  get namegiverDocument() {
    return fromUuid( this.namegiver );
  }

  /**
   * Get the selected class document.
   * @type {Promise<ItemEd|null>}
   */
  get classDocument() {
    return fromUuid( this.selectedClass );
  }

  /**
   * Calculate the number of available points to spend on attributes.
   * @type {number}
   */
  get availableAttributePoints() {
    const startingPoints = getSetting( "charGenAttributePoints" );
    return Object.values( this.attributes ).reduce(
      ( points, attributeProperties ) => {
        return points - attributeProperties.cost;
      },
      startingPoints
    );
  }

  /**
   * Get all documents and adapt their level according to `this.abilities`.
   * @returns {Promise<Awaited<Document|null>[]>}  A Promise that resolves to an
   *                                              array of ability documents.
   */
  get abilityDocuments() {
    const allAbilities = Object.entries( this.abilities ).reduce( ( accumulator, [ category, abilities ] ) => {

      const abilities_modded = Object.entries( abilities ).map( async ( [ uuid, level ] ) => {
        const itemDocument = ( await fromUuid( uuid ) ).toObject();
        let initialLevel = level;

        const abilityCategory = category === "class" ? "discipline" : category;
        // Treat namegiver talents as "other" talents so they are always included
        const talentCategoryToSet = category === "namegiver" ? "other" : abilityCategory;

        if ( Object.keys( LEGEND.talentCategory ).includes( talentCategoryToSet ) ) itemDocument.system.talentCategory = talentCategoryToSet;
        // Set initial level to 1 for free talents with level 0, but preserve assigned levels for namegiver talents
        if ( initialLevel === 0 && abilityCategory === "free" ) initialLevel = 1;
        if ( abilityCategory !== "special" ) itemDocument.system.level = initialLevel;

        return itemDocument;
      } );

      return accumulator.concat( abilities_modded );
    }, [] );

    return Promise.all( allAbilities );
  }

  /**
   * Get all spell documents selected in the character generation.
   * @type {Promise<ItemEd[]>}
   */
  get spellDocuments() {
    const allSpells = this.spells.map( async ( spell ) => await fromUuid( spell ) );

    return Promise.all( allSpells );
  }

  /**
   * Get all equipment documents selected in the character generation.
   * @type {Promise<ItemEd[]>}
   */
  get equipmentDocuments() {
    const allEquipment = this.equipment.map( async ( equipment ) => await fromUuid( equipment ) );

    return Promise.all( allEquipment );
  }

  /**
   * Get the selected optional ability.
   * @type {string}
   */
  get abilityOption() {
    return Object.keys( this.abilities.optional )[0];
  }

  /**
   * Get the class abilities.
   * @type {object}
   */
  get classAbilities() {
    return this.abilities.class;
  }

  /**
   * Get the namegiver abilities.
   * @type {object}
   */
  get namegiverAbilities() {
    return this.abilities.namegiver;
  }

  // endregion

  // region Get-Methods
  
  /**
   * Get the namegiver abilities as UUIDs.
   * @returns {Promise<string[]>}  An array of ability UUIDs.
   */
  async getNamegiverAbilities() {
    const namegiver = await this.namegiverDocument;
    if ( !namegiver ) return [];
  
    const abilitiesUuid = namegiver.system.abilities || [];
    const abilities = await Promise.all( abilitiesUuid.map( async ( abilityUuid ) => {
      const ability = await fromUuid( abilityUuid );
      return ability.type === SYSTEM_TYPES.Item.talent ? abilityUuid : null;
    } ) );
  
    return abilities.filter( uuid => uuid !== null );
  }

  /**
   * @typedef {object} PreviewValues
   * @property {number} previous  The value at the previous attribute step.
   * @property {number} current   The value at the current attribute step.
   * @property {number} next      The value at the next attribute step.
   */

  /**
   * @typedef {object} CharacteristicsPreviewData
   * @property {object}        health                            Health-related characteristics.
   * @property {PreviewValues} health.unconsciousness            Unconsciousness rating.
   * @property {PreviewValues} health.death                      Death rating.
   * @property {PreviewValues} health.woundThreshold              Wound threshold.
   * @property {PreviewValues} health.recoveryPerDay              Recovery tests per day.
   * @property {PreviewValues} health.recoveryStep                Recovery step.
   * @property {object}        characteristics                    Other characteristics.
   * @property {object}        characteristics.defenses            Defense ratings.
   * @property {PreviewValues} characteristics.defenses.physical  Physical defense rating.
   * @property {PreviewValues} characteristics.defenses.mystic    Mystic defense rating.
   * @property {PreviewValues} characteristics.defenses.social    Social defense rating.
   * @property {object}        characteristics.armor               Armor ratings.
   * @property {PreviewValues} characteristics.armor.physical     Physical armor rating.
   * @property {PreviewValues} characteristics.armor.mystic       Mystic armor rating.
   * @property {object}        characteristics.other               Miscellaneous characteristics.
   * @property {PreviewValues} characteristics.other.carryingCapacity  Carrying capacity.
   * @property {PreviewValues} characteristics.other.initiativeStep    Initiative step.
   */

  /**
   * Calculate a preview of characteristics based on selected attributes.
   * @returns {Promise<CharacteristicsPreviewData>}  The characteristics preview data.
   */
  async getCharacteristicsPreview() {
    const lookup = LEGEND.characteristicsTable;
    const finalValues = await this.getFinalAttributeValues();
    return {
      health: {
        unconsciousness: this._getPreviewValues( lookup, "unconsciousRating", finalValues.tou ),
        death:           this._getPreviewValues( lookup, "deathRating", finalValues.tou ),
        woundThreshold:  this._getPreviewValues( lookup, "woundThreshold", finalValues.tou ),
        recoveryPerDay:  this._getPreviewValues( lookup, "recovery", finalValues.tou ),
        recoveryStep:    this._getPreviewValues( lookup, "step", finalValues.tou ),
      },
      characteristics: {
        defenses: {
          physical: this._getPreviewValues( lookup, "defenseRating", finalValues.dex ),
          mystic:   this._getPreviewValues( lookup, "defenseRating", finalValues.per ),
          social:   this._getPreviewValues( lookup, "defenseRating", finalValues.cha ),
        },
        armor: {
          physical: {
            previous: 0,
            current:  0,
            next:     0,
          },
          mystic: this._getPreviewValues( lookup, "armor", finalValues.wil ),
        },
        other: {
          carryingCapacity: this._getPreviewValues( lookup, "carryingCapacity", finalValues.str ),
          initiativeStep:   this._getPreviewValues( lookup, "step", finalValues.dex ),
        },
      },
    };
  }

  /**
   * Helper to get preview values from a lookup table.
   * @param {object} lookupTable  The table to look up values in.
   * @param {string} key          The key to look up.
   * @param {number} index        The index (attribute value) to look up.
   * @returns {PreviewValues}     The previous, current, and next values.
   * @private
   */
  _getPreviewValues( lookupTable, key, index ) {
    const lookup = lookupTable ?? LEGEND.characteristicsTable;
    return {
      previous: lookup[key][index-1],
      current:  lookup[key][index],
      next:     lookup[key][index+1],
    };
  }

  /**
   * Get the final value for a specific attribute.
   * @param {string} attribute  The attribute ID.
   * @returns {Promise<number>}  The final attribute value.
   */
  async getFinalAttributeValue( attribute ) {
    return await this.getBaseAttributeValue( attribute ) + this.attributes[attribute].change;
  }

  /**
   * Get the final values for all attributes.
   * @returns {Promise<Record<keyof typeof attributes, number>>}  An object containing all final attribute values.
   */
  async getFinalAttributeValues() {
    const updateData = {};
    for ( const attribute of Object.keys( this.attributes ) ){
      const baseValue = await this.getBaseAttributeValue( attribute );
      updateData[attribute] = baseValue + this.attributes[attribute].change;
    }
    return updateData;
  }

  /**
   * Get the base value for an attribute from the namegiver document.
   * @param {string} attribute  The attribute ID.
   * @returns {Promise<number>}  The base attribute value.
   */
  async getBaseAttributeValue( attribute ) {
    const document = await this.namegiverDocument;
    return document?.system?.attributeValues[attribute] ?? 10;
  }

  /**
   * Calculate the maximum number of points to spend on spells.
   * @returns {Promise<number>}  The maximum spell points.
   */
  async getMaxSpellPoints() {
    return getAttributeStepFromValue( await this. getFinalAttributeValue( "per" ) );
  }

  /**
   * Calculate the number of available points to spend on spells.
   * @returns {Promise<number>}  The available spell points.
   */
  async getAvailableSpellPoints() {
    const currentSpellLevels = await Promise.all(
      Array.from(
        this.spells,
        async spellUuid => ( await fromUuid( spellUuid ) ).system.level
      )
    );
    return ( await this.getMaxSpellPoints() ) - sum( currentSpellLevels );
  }

  /**
   * Determine the casting type (e.g. "spellcasting") from class abilities.
   * @returns {Promise<string|undefined>}  The casting type.
   */
  async getCastingType() {
    for ( const abilityUuid of Object.keys( this.abilities.class ) ) {
      let ability = await fromUuid( abilityUuid );

      if ( ability?.system.rollType === "threadWeaving" ) return ability.system.castingType;
    }
    return undefined;
  }

  /**
   * Get the documents for language skills.
   * @returns {Promise<{speak: ItemEd, readWrite: ItemEd}>}  An object with speak and readWrite skill documents.
   */
  async getLanguageDocuments() {
    const languageSkills = await Promise.all( Object.keys( this.abilities.language ).map( async ( languageUuid ) => fromUuid( languageUuid ) ) );
    return {
      speak:     languageSkills.find( skill => skill?.system.edid === getSetting( "edidLanguageSpeak" ) ),
      readWrite: languageSkills.find( skill => skill?.system.edid === getSetting( "edidLanguageRW" ) ),
    };
  }

  /**
   * Get the current ranks for language skills.
   * @returns {Promise<{speak: numbers, readWrite: number}>}  An object with speak and readWrite skill ranks.
   */
  async getLanguageSkillRanks() {
    const languageSkills = await this.getLanguageDocuments();
    return {
      speak:     this.abilities.language[languageSkills.speak?.uuid],
      readWrite: this.abilities.language[languageSkills.readWrite?.uuid],
    };
  }

  // endregion

  // region Set-Methods

  /**
   * Updates the {@link CharacterGenerationData.abilities } object to set the chosen ability option while removing the
   * existing one, if it exists.
   * @param {string} abilityUuid - The unique identifier of the ability to be set as optional.
   * @returns {void} This method does not return any value.
   */
  setAbilityOption( abilityUuid ) {
    this.updateSource( {
      abilities: {
        optional: {
          [ abilityUuid ]:                                      0,
          [ Object.keys( this.abilities.optional )[ 0 ] ]:      _del,
        },
      },
    }, {
      clean: {
        expand: false,
      },
    } );
  }

  /**
   * Updates the abilities available for the selected class.
   * @param {ItemEd} selectedClassDocument - The document representing the selected class.
   * The class needs to have {@link AdvancementData}.
   */
  setClassAbilities( selectedClassDocument ) {
    // only update if selected class changes
    if ( !selectedClassDocument || ( this.selectedClass === selectedClassDocument.uuid ) ) return;

    const firstLevelAbilities = selectedClassDocument.system?.advancement?.levels?.[1]?.abilities ?? {};

    this.updateSource( {
      abilities: {
        "class":   _replace( Object.fromEntries( firstLevelAbilities.class.map( ability => [ ability, 0 ] ) ) ),
        "free":    _replace( Object.fromEntries( firstLevelAbilities.free.map( ability => [ ability, 0 ] ) ) ),
        "special": _replace( Object.fromEntries( firstLevelAbilities.special.map( ability => [ ability, 0 ] ) ) ),
      }
    }, {
      clean: {
        expand: false,
      },
    } );
  }

  /**
   * Updates the abilities for a namegiver based on the provided namegiver document.
   * Only updates when the namegiver changes.
   * @param {ItemEd} namegiverDocument - The document representing the namegiver.
   */
  setNamegiverAbilities( namegiverDocument ) {
    // Only update data if namegiver changes
    if ( !namegiverDocument || ( this.namegiver === namegiverDocument.uuid ) ) return;

    this.updateSource( {
      abilities: {
        namegiver: Object.fromEntries( namegiverDocument.system.abilities.map( ability => [ ability, 0 ] ) ),
      }
    }, {
      clean: {
        expand: false,
      },
    } );
  }

  // endregion

  // region Abilities

  /**
   * Add an ability to the character generation data.
   * @param {string} abilityUuid  The UUID of the ability.
   * @param {string} abilityType  The category of the ability.
   * @returns {object}            The updated data.
   */
  async addAbility( abilityUuid, abilityType ) {
    const abilityData = this.abilities[abilityType];
    abilityData[abilityUuid] = 0;
    return this.updateSource(
      { abilities: { [abilityType]: abilityData } },
      { clean: { expand: false } },
    );
  }

  /**
   * Remove skills with a rank of zero.
   */
  async removeRankZeroSkills() {
    /**
     * Predicate to filter for values less than or equal to zero.
     * @param {string} key   The key to check.
     * @param {number} value The value to check.
     * @returns {boolean}    True if the value is <= 0.
     */
    const lessOrEqualZeroPredicate = function ( key, value ) {
      return value <= 0;
    };
    const artisanData = prepareKeysForDeletion( filterObject(
      this.abilities.artisan, lessOrEqualZeroPredicate
    ) );
    const knowledgeData = prepareKeysForDeletion( filterObject(
      this.abilities.knowledge, lessOrEqualZeroPredicate
    ) );
    const generalData = prepareKeysForDeletion( filterObject(
      this.abilities.general, lessOrEqualZeroPredicate
    ) );

    return this.updateSource( {
      abilities: {
        artisan:   artisanData,
        knowledge: knowledgeData,
        general:   generalData,
      }
    }, {
      clean: {
        expand: false,
      },
    } );
  }

  /**
   * Change the rank of an ability.
   * @param {string} abilityUuid  The UUID of the ability.
   * @param {string} abilityType  The category of the ability.
   * @param {string} changeType   "increase" or "decrease".
   * @returns {Promise<object>}   The updated data.
   */
  async changeAbilityRank( abilityUuid, abilityType, changeType ) {
    const isSkill = [ "artisan", "knowledge", "general", "language" ].includes( abilityType );
    const isOptionalTalent = abilityType === "optional";

    if ( isOptionalTalent && !this.abilities.optional.hasOwnProperty( abilityUuid ) ) {
      ui.notifications.warn( _loc(
        "ED.Dialogs.CharGen.Errors.optionalTalentNotSelected"
      ) );
      return;
    }

    if (
      isSkill && !this.abilities[abilityType].hasOwnProperty( abilityUuid )
    ) await this.addAbility( abilityUuid, abilityType );

    const oldRank = this.abilities[abilityType][abilityUuid];
    let newRank = this.abilities[abilityType][abilityUuid];
    switch ( changeType ) {
      case "increase":
        newRank++;
        break;
      case "decrease":
        newRank--;
        break;
    }

    let isRankValid = newRank >= CharacterGenerationData.minAbilityRank
      && newRank <= getSetting( "charGenMaxRank" );
    if ( abilityType === "language" ) {
      const languageSkill = await fromUuid( abilityUuid );
      if ( languageSkill.system.edid === getSetting( "edidLanguageSpeak" ) ) isRankValid &&= newRank >= LEGEND.availableRanks.speak;
      else if ( languageSkill.system.edid === getSetting( "edidLanguageRW" ) ) isRankValid &&= newRank >= LEGEND.availableRanks.readWrite;
    }

    const costDifference = newRank - oldRank;
    const availabilityType = this._getAvailabilityType( abilityType, costDifference );
    if ( !( ( this.availableRanks[availabilityType] - costDifference ) >= 0 ) || !isRankValid ) {
      ui.notifications.warn( _loc(
        "ED.Dialogs.CharGen.Errors.noMoreSkillRanks"
      ) );
      return ;
    }

    const updateDiff = await this.updateSource( {
      abilities: {
        [abilityType]: {
          [abilityUuid]: newRank
        }
      },
      availableRanks: {
        [availabilityType]: this.availableRanks[availabilityType] - costDifference
      }
    }, {
      clean: {
        expand: false,
      },
    } );
    await this.removeRankZeroSkills();
    return updateDiff;
  }

  /**
   * Change an attribute modifier and update costs.
   * @param {string} attribute   The attribute ID.
   * @param {"increase"|"decrease"} changeType  "increase" or "decrease".
   */
  async changeAttributeModifier( attribute, changeType ) {
    let newModifier = this.attributes[attribute].change;
    switch ( changeType ) {
      case "increase":
        newModifier++;
        break;
      case "decrease":
        newModifier--;
        break;
    }
    const isModifierValid = (
      newModifier >= CharacterGenerationData.minAttributeModifier
      && newModifier <= CharacterGenerationData.maxAttributeModifier
    );

    const oldCost = this.attributes[attribute].cost;
    const newCost = LEGEND.attributePointsCost[newModifier];
    // Add old cost, otherwise they're included in the calculation of available points
    if ( ( newCost > ( this.availableAttributePoints + oldCost ) ) || !isModifierValid ) {
      ui.notifications.warn( _loc(
        "ED.Dialogs.CharGen.Errors.noMoreAttributeChange"
      ) );
      return ;
    }

    const baseValue = await this.getBaseAttributeValue( attribute );
    const finalValue = baseValue + newModifier;

    return this.updateSource( {
      attributes: {
        [attribute]: {
          change:     newModifier,
          cost:       newCost,
          finalValue: finalValue,
        }
      }
    } );
  }

  /**
   * @typedef {("talent"|"devotion"|"general"|"special"|"artisan"|"knowledge")} AbilityClassType
   */

  /**
   * Get the document type for an ability category (e.g., talent or devotion).
   * @param {string} abilityType     The ability category.
   * @returns {AbilityClassType}     The internal category type.
   * @protected
   */
  _getAbilityClassType( abilityType ) {
    const isClass = [ "class", "optional", "free", "namegiver" ].includes( abilityType );
    if ( isClass && this.isAdept ) return "talent";
    if ( isClass && !this.isAdept ) return "devotion";
    if ( abilityType === "language" ) return "general";
    return abilityType;
  }

  /**
   * Get the availability type for spending/refunding points.
   * @param {string} abilityType        The ability category.
   * @param {number} costDifference    The change in points.
   * @returns {AbilityClassType}       The category to use for points.
   * @protected
   */
  _getAvailabilityType( abilityType, costDifference ) {
    // for artisan and knowledge skill:
    // when spending points (costDifference > 0) use the abilityType available ranks first, if not enough use general
    // when refunding points (costDifference < 0) make sure that the available ranks of the given type
    // are their maximum minus the current assigned ranks after refunding to general
    if ( [ "artisan", "knowledge" ].includes( abilityType ) ) {
      const assignedRanks = sum( Object.values( this.abilities[abilityType] ) ) + costDifference;
      const availableRanks = this.availableRanks[abilityType];
      const maxAvailableRanks = LEGEND.availableRanks[abilityType];
      if ( costDifference > 0 ) {
        if ( availableRanks > 0 ) return abilityType;
        return "general";
      }
      if ( assignedRanks <= ( maxAvailableRanks + costDifference ) ) return abilityType;
      return "general";
    }
    return this._getAbilityClassType( abilityType ) ;
  }

  // endregion

  // region Spells

  /**
   * Add a spell to the character generation data.
   * @param {string} spellUuid  The UUID of the spell.
   * @returns {Promise<object>}  The differential update data.
   */
  async addSpell( spellUuid ) {
    if ( !spellUuid ) return {};

    const spellLevel = ( await fromUuid( spellUuid ) ).system.level;
    const availablePoints = await this.getAvailableSpellPoints();
    if ( spellLevel <= availablePoints ) {
      return this.updateSource( {
        spells: ( new Set( this.spells ) ).add( spellUuid )
      } );
    } else {
      ui.notifications.warn( _loc(
        "ED.Dialogs.CharGen.Errors.noMoreSpellPoints"
      ) );
      return {};
    }
  }

  /**
   * Remove a spell from the character generation data.
   * @param {string} spellUuid  The UUID of the spell.
   * @returns {Promise<object>}  The differential update data.
   */
  async removeSpell( spellUuid ) {
    if ( !spellUuid ) return {};
    const newSpellSet = new Set( this.spells );
    newSpellSet.delete( spellUuid );
    return this.updateSource( { spells: newSpellSet } );
  }

  // endregion

  // region Equipment

  /**
   * Add equipment to the character generation data.
   * @param {string} equipmentUuid  The UUID of the equipment.
   * @returns {Promise<object>}     The differential update data.
   */
  async addEquipment( equipmentUuid ) {
    if ( !equipmentUuid ) return {};
    return this.updateSource( {
      equipment: ( new Set( this.equipment ) ).add( equipmentUuid )
    } );
  }

  /**
   * Remove equipment from the character generation data.
   * @param {string} equipmentUuid  The UUID of the equipment.
   * @returns {Promise<object>}     The differential update data.
   */
  async removeEquipment( equipmentUuid ) {
    if ( !equipmentUuid ) return {};
    const newEquipmentSet = new Set( this.equipment );
    newEquipmentSet.delete( equipmentUuid );
    return this.updateSource( { equipment: newEquipmentSet } );
  }

  // endregion

  // region Methods

  /**
   * @typedef {"attributes"|"classAbilities"|"skills"|"spells"} ResettableCategoryType
   */

  /**
   * Reset points for a given category.
   * @param {ResettableCategoryType} type  The category to reset.
   */
  async resetPoints( type ) {
    const updateData = await this.getResetData( type );
    this.updateSource( updateData, { clean: { expand: false } } );
    return this.removeRankZeroSkills();
  }

  /**
   * Get the reset data for a given category.
   * @param {ResettableCategoryType} type  The category to reset.
   * @returns {Promise<object>}  The reset data.
   */
  async getResetData( type ) {
    let updateData = {};

    switch ( type ) {

      case "attributes": {
        const updatePayload = {};
        for ( const attribute of Object.keys( this.attributes ) ) {
          updatePayload[attribute] = {
            change: 0,
            cost:   0
          };
        }
        updateData = { attributes: updatePayload };
        break;
      }
      case "classAbilities": {
        const classOptions = Object.fromEntries(
          Object.entries( this.abilities.optional ).map(
            ( [ uuid, _ ] ) => [ uuid, 0 ]
          )
        );
        const classAbilities = Object.fromEntries(
          Object.entries( this.abilities.class ).map(
            ( [ uuid, _ ] ) => [ uuid, 0 ]
          )
        );

        const abilitiesPayload = {
          optional: classOptions,
          class:    classAbilities
        };
        const availableRanksPayload = {
          talent:   LEGEND.availableRanks.talent,
          devotion: LEGEND.availableRanks.devotion
        };

        updateData = {
          abilities:      abilitiesPayload,
          availableRanks: availableRanksPayload
        };
        break;
      }
      case "skills": {
        const skillsPayload = {};
        for ( const abilityType of [ "artisan", "knowledge", "general", "readWrite", "speak" ] ) {
          skillsPayload[abilityType] = mapObject(
            this.abilities[abilityType] ?? {},
            ( uuid, _ ) => [ uuid, 0 ]
          );
        }
        // Reset the language documents already selected by the wizard.
        const { speak, readWrite } = await this.getLanguageDocuments();
        const skillLanguageSpeak = speak ?? await getSingleGlobalItemByEdid(
          getSetting( "edidLanguageSpeak" ),
          SYSTEM_TYPES.Item.skill,
        );
        const skillLanguageRW = readWrite ?? await getSingleGlobalItemByEdid(
          getSetting( "edidLanguageRW" ),
          SYSTEM_TYPES.Item.skill,
        );
        skillsPayload.language = {
          [skillLanguageSpeak.uuid]: LEGEND.availableRanks.speak,
          [skillLanguageRW.uuid]:    LEGEND.availableRanks.readWrite
        };

        const availableSkillRanksPayload = {
          artisan:   LEGEND.availableRanks.artisan,
          knowledge: LEGEND.availableRanks.knowledge,
          general:   LEGEND.availableRanks.general,
          readWrite: LEGEND.availableRanks.readWrite,
          speak:     LEGEND.availableRanks.speak
        };

        updateData = {
          abilities:      skillsPayload,
          availableRanks: availableSkillRanksPayload,
          // reset selected languages as well, since they might be more than the default ranks
          languages:      {
            speak:     [],
            readWrite: []
          }
        };
        break;
      }
      case "spells": {
        updateData = { spells: new Set() };
      }
    }

    return updateData;
  }

  // endregion

}