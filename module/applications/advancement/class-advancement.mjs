import ClassTemplate from "../../data/item/templates/class.mjs";
import PromptFactory from "../global/prompt-factory.mjs";
import ApplicationEd from "../api/application.mjs";
import { SYSTEM_TYPES } from "../../constants/constants.mjs";
import * as SYSTEM from "../../config/system.mjs";
import { getAllDocuments } from "../../helpers/document.mjs";
import { linkForUuid } from "../../helpers/formatting.mjs";
import { getSetting } from "../../helpers/settings.mjs";

const { isEmpty } = foundry.utils;

/**
 * The dialog for guided advancements in classes (discipline, paths, questors).
 */
export default class ClassAdvancementDialog extends ApplicationEd {

  // region Static Properties

  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    id:       "class-advancement-dialog-{id}",
    uniqueId: String( ++foundry.applications.api.ApplicationV2._appId ),
    classes:  [ "class-advancement-dialog" ],
    window:   {
      icon:  `fa-thin ${SYSTEM.icons.classAdvancement}`,
      title: "ED.Dialogs.Title.classAdvancement",
    },
    actions: {
      continue: this._continue,
      goBack:   this._goBack,
      complete:  this._complete,
    },
    form:    {
      handler:        ClassAdvancementDialog.#onFormSubmission,
      submitOnChange: true,
    },
  };

  /** @inheritDoc */
  static PARTS = {
    requirements: {
      template:   "systems/ed4e/templates/advancement/advancement-requirements.hbs",
      id:         "advancement-requirements",
      classes:    [ "advancement-requirements", "scrollable" ],
      scrollable: [ "" ],
    },
    optionChoice:   {
      template:   "systems/ed4e/templates/advancement/class-advancement-option-choice.hbs",
      id:         "advancement-option-choice",
      classes:    [ "advancement-option-choice", "scrollable" ],
      scrollable: [ "" ],
    },
    spellSelection: {
      template:   "systems/ed4e/templates/advancement/class-advancement-spell-selection.hbs",
      id:         "advancement-spell-selection",
      classes:    [ "advancement-spell-selection", "scrollable" ],
      scrollable: [ "" ],
    },
    summary:        {
      template:   "systems/ed4e/templates/advancement/class-advancement-summary.hbs",
      id:         "advancement-summary",
      classes:    [ "advancement-summary", "scrollable" ],
      scrollable: [ "" ],
    },
    footer:         {
      template: "templates/generic/form-footer.hbs",
      classes:  [ "flexrow" ],
    },
  };

  // endregion

  // region Static Methods

  /**
   * Wait for dialog to be resolved.
   * @param {ItemEd} classItem                  The class item for which to display advancement options.
   * @param {Partial<Configuration>} [options]  Options used to configure the Application instance.
   * @param {object} [options.resolve]          The function to call when the dialog is resolved.
   * @returns {Promise<
   * {spendLp: string, abilityChoice: string, spells: Set<string>}
   * >}                                           The selected options of the dialog. The abilityChoice
   */
  static async waitPrompt( classItem, options = {} ) {
    return new Promise( ( resolve ) => {
      options.resolve = resolve;
      new this( classItem, options ).render( true, { focus: true } );
    } );
  }

  // endregion

  // region Properties

  STEPS = [
    "requirements",
    "optionChoice",
    "spellSelection",
    "summary",
  ];

  /**
   * Button to navigate to the previous step in the dialog.
   * Sourced from {@link PromptFactory.goBackButton}.
   * Used in steps where the user can go back to review or modify their choices.
   */
  buttonGoBack = PromptFactory.goBackButton;

  /**
   * Button to proceed to the next step in the dialog.
   * Sourced from {@link PromptFactory.continueButton}.
   * Marked as the default action for steps where the user can continue.
   */
  buttonContinue = Object.assign( PromptFactory.continueButton, { default: true } );

  /**
   * Button to finalize the dialog and complete the process.
   * Sourced from {@link PromptFactory.completeButton}.
   * Marked as the default action for the final step of the dialog.
   */
  buttonComplete = Object.assign( PromptFactory.completeButton, { default: true } );

  // endregion

  // region Getters

  /** @inheritdoc */
  get _reRenderFooter() {
    return true;
  }


  /**
   * Retrieves data associated with a specific advancement level.
   *
   * @param {number|string} level - The level for which to fetch the data. Can be a number or a string representation of the level.
   * @return {AdvancementLevelData|undefined} The data corresponding to the specified level, or undefined if no data is found.
   */
  _getLevelData( level ) {
    return this.classItem?.system?._getAdvancementLevelData?.( level )
      ?? this.classItem?.system?.advancement?.levels?.[level]
      ?? this.classItem?.system?.advancement?.levels?.[String( level )];
  }

  // endregion

  /**
   * @inheritDoc
   * @param {ItemEd} classItem                  The class item for which to display advancement options. Must be on its
   *                                            original level.
   * @param {Partial<Configuration>} [options]  Options used to configure the Application instance.
   */
  constructor( classItem, options = {} ) {

    if ( !classItem ) throw new Error( "A class item is required to create a class advancement dialog." );
    if ( !( classItem.system instanceof ClassTemplate ) && !classItem.system.hasMixin( ClassTemplate ) )
      throw new TypeError( "The provided item is not a class item." );

    super( options );

    this.resolve = options.resolve;

    this.currentStep = 0;

    this.classItem = classItem;
    this.actor = this.classItem.actor;

    this.currentLevel = this.classItem.system.level;
    this.nextLevel = this.currentLevel + 1;
    this.learning = this.currentLevel === 0;

    const nextLevelData = this._getLevelData( this.nextLevel ) ?? {};

    this.abilityUuidsByPoolType = nextLevelData.abilities ?? {
      class:   [],
      free:    [],
      special: [],
    };
    this.selectedOption = "";
    this.selectedSpells = new Set();
    this.effectsGained = nextLevelData.effects ?? [];
  }

  // region Rendering

  /** @inheritDoc */
  async _prepareContext( options = {} ) {
    const context = await super._prepareContext( options );

    this.castingType ??= await this.classItem.system.getCastingType();

    context.render = {
      requirements:   this.currentStep === 0,
      optionChoice:   this.currentStep === 1,
      spellSelection: this.currentStep === 2,
      summary:        this.currentStep === 3,
    };

    context.classItem = this.classItem;
    context.learning = this.learning;
    context.config = CONFIG.ED4E;

    context.writtenRules = context.learning ? this.classItem.system.learnRules : this.classItem.system.increaseRules;
    context.requirementGroups = this.classItem.system.increaseValidationData;

    context.abilityOptionsByTier = this.classItem.system.advancement.availableAbilityOptions;
    context.selectedOption = this.selectedOption;

    const allSpellUuids = this.castingType
      ? await getAllDocuments(
        "Item",
        SYSTEM_TYPES.Item.spell,
        true,
        "OBSERVER",
        [ "system.spellcastingType" ],
        spell => spell.system?.spellcastingType === this.castingType
      ) : [];
    const allSpellDocs = await Promise.all( allSpellUuids.map( uuid => fromUuid( uuid ) ) );
    
    const ownedSpellEdIDs = this.actor.itemTypes.spell.map( s => s.system.edid ).filter( Boolean );
    const spellsNotLearnedYet = allSpellDocs.filter( spell => !ownedSpellEdIDs.includes( spell.system.edid ) );

    // Group spells by level
    const spellsByLevel = {};
    for ( const spell of spellsNotLearnedYet ) {
      if ( spell?.system?.level !== undefined ) {
        const level = spell.system.level;
        if ( !spellsByLevel[level] ) {
          spellsByLevel[level] = [];
        }
        spellsByLevel[level].push( spell.uuid );
      }
    }

    // Convert to sorted array of objects for template iteration
    context.spellsByLevel = Object.keys( spellsByLevel )
      .sort( ( a, b ) => parseInt( a, 10 ) - parseInt( b, 10 ) )
      .map( level => ( {
        level:  parseInt( level, 10 ),
        spells: spellsByLevel[level]
      } ) );

    // Keep the flat list for backwards compatibility
    context.availableSpells = spellsNotLearnedYet;
    context.selectedSpells = Array.from( this.selectedSpells );

    context.nextLevel = this.nextLevel;
    const currentLevelData = this._getLevelData( this.currentLevel ) ?? {};
    const nextLevelData = this._getLevelData( this.nextLevel ) ?? {};

    context.tier = {
      current: currentLevelData.tier,
      next:    nextLevelData.tier,
    };
    context.tierChanged = context.tier.current !== context.tier.next;

    context.abilityOptionGained = !!this.selectedOption;
    context.abilityOption = this.selectedOption;
    context.gainedAbilities = context.abilityOptionGained
      || !isEmpty( this.abilityUuidsByPoolType.class )
      || !isEmpty( this.abilityUuidsByPoolType.free )
      || !isEmpty( this.abilityUuidsByPoolType.special );
    context.abilitiesGained = this.abilityUuidsByPoolType;

    context.spellsGained = this.selectedSpells;

    context.resourceStep = {
      current: currentLevelData.resourceStep,
      next:    nextLevelData.resourceStep,
    };
    context.resourceStepChanged = context.resourceStep.current !== context.resourceStep.next;

    context.buttons = [
      PromptFactory.cancelButton,
    ];

    switch ( this.STEPS[ this.currentStep ] ) {
      case "requirements":
        context.buttons.push( this.buttonContinue );
        break;
      case "optionChoice":
        context.buttons.push( this.buttonGoBack );
        context.buttons.push( this.buttonContinue );
        break;
      case "spellSelection":
        context.buttons.push( this.buttonGoBack );
        context.buttons.push( this.buttonContinue );
        break;
      case "summary":
        context.effectLinks = await Promise.all(
          Array.from( this.effectsGained, uuid => linkForUuid( uuid ) )
        );
        context.buttons.push( this.buttonGoBack );
        context.buttons.push( this.buttonComplete );
        break;
    }

    return context;
  }

  // endregion

  // region Form Handling

  /**
   * Handles form submission for the class advancement dialog.
   * @param {Event} event The event object triggered by the form submission.
   * @param {HTMLElement} form The form element.
   * @param {object} formData The form data.
   */
  static async #onFormSubmission( event, form, formData ) {
    const data = foundry.utils.expandObject( formData.object );
    this.selectedOption = data.selectedOption ?? this.selectedOption;
    
    // Filter out null values from checkbox array - unchecked checkboxes become null
    const spells = Array.isArray( data.selectedSpells )
      ? data.selectedSpells
      : [ data.selectedSpells ];
    this.selectedSpells = new Set( spells.filter( spell => typeof spell === "string" && spell.length > 0 ) );

    // Re-render to update the UI with the new selections
    this.render();
  }

  // endregion

  // region Event Handlers

  /**
   * Handles the click event for the continue button.
   * @param {Event} event The event object triggered by the button click.
   * @param {HTMLElement} target The target element.
   */
  static async _continue( event, target ) {
    if ( this.currentStep === 0 )
      this.currentStep++;
    else if ( this.castingType && getSetting( "lpTrackingLearnSpellsOnCircleUp" ) )
      this.currentStep++;
    else
      this.currentStep = this.STEPS.length - 1;

    this.render();
  }

  /**
   * Handles the click event for the go back button.
   * @param {Event} event The event object triggered by the button click.
   * @param {HTMLElement} target The target element.
   */
  static async _goBack( event, target ) {
    if ( this.currentStep === 1 ) this.currentStep--;
    else if ( this.castingType ) this.currentStep--;
    else if ( this.currentStep === 3 ) this.currentStep = 1;
    else return;

    this.render();
  }

  /**
   * Handles the click event for the complete button.
   * @param {Event} event The event object triggered by the button click.
   * @param {HTMLElement} target The target element.
   * @returns {Promise<void>} A promise that resolves when the dialog is closed.
   */
  static async _complete( event, target ) {
    this.resolve?.( {
      proceed:       true,
      abilityChoice: this.selectedOption,
      spells:        this.selectedSpells,
    } );
    return this.close();
  }

  // endregion

}