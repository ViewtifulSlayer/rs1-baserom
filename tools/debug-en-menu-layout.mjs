// Human-editable layout table for the RS1 debug-en text menu.
//
// Edit labels and coordinates here, then run the debug-en generator/check loop
// described in RUNBOOK.md (section "Debug-en menu layout editing").
//
// Conventions:
//   - Rows are zero-based text rows (the dialog uses rows 3-24).
//   - Cols are zero-based text columns inside the dialog box.
//   - boxWidth is the cell width of the dialog drawn by appendPreamble.
//   - Fixed labels are { row, col, text } cells.
//   - Packed-string screens keep an ordered `strings` map (byte order matters)
//     and `labels` cells reference keys in that map.
//   - Repeated layouts (lists, bit grids) keep their stride in `layout`.
//   - Bit/column grids currently require a 2-column stride (digit + space);
//     the generator rejects other values with an explicit error.
//   - Text may use only A-Z, a-z, 0-9, space and `/`.

export const DEBUG_EN_MENU_LAYOUT = {
  // Menu/preamble streams. Top and Field Cmds row labels are in display order;
  // the generator pairs them with their actions/goto targets in the same order.
  streams: {
    top: {
      title: 'Debug Menu',
      subtitle: null,
      boxWidth: 15,
      showFace: true,
      rows: ['Map Warp', 'Edit Party', 'Edit Items', 'Edit Magic', 'Edit Money', 'Field Cmds', 'Toggles', 'Battle Rank']
    },
    warp: { title: 'Map Warp', subtitle: 'HEX EDIT', boxWidth: 28 },
    money: { title: 'Debug Menu', subtitle: 'EDIT MONEY', boxWidth: 24 },
    fieldMenu: {
      title: 'Field Cmds',
      subtitle: 'PICK PAGE',
      boxWidth: 20,
      rows: [
        { label: 'Item Rwd', value: '09' },
        { label: 'Gold Rwd', value: '0A' },
        { label: 'Reward Flags', value: null },
        { label: 'Audio', value: '0B' },
        { label: 'City Ovl', value: '0C' },
        { label: 'Magic Shops', value: null },
        { label: 'World Map', value: '0D' },
        { label: 'Battles', value: '0E' },
        { label: 'Screen FX', value: '0F' }
      ]
    },
    cityOverlay: { title: 'Field Cmds', subtitle: 'CITY OVERLAY', boxWidth: 28 },
    rewardFlags: { title: 'Field Cmds', subtitle: 'REWARD FLAGS', boxWidth: 28 },
    magicShops: { title: 'Field Cmds', subtitle: 'MAGIC SHOPS', boxWidth: 30 },
    party: { title: 'Debug Menu', subtitle: 'EDIT PARTY', boxWidth: 30 },
    magic: { title: 'Debug Menu', subtitle: 'EDIT MAGIC', boxWidth: 30 },
    toggles: { title: 'Debug Menu', subtitle: 'TOGGLES', boxWidth: 30 },
    worldMap: { title: 'Field Cmds', subtitle: 'WORLD MAP', boxWidth: 28 },
    fieldCommandPage: { title: 'Field Cmds', subtitle: 'HEX EDIT', boxWidth: 28 },
    screenFx: { title: 'Field Cmds', subtitle: 'SCREEN FX', boxWidth: 28 },
    battleRank: { title: 'Debug Menu', subtitle: 'BATTLE RANK', boxWidth: 30 },
    itemPage: {
      titlePrefix: 'Item ',
      titleSeparator: '/',
      subtitle: 'SLOT ID QTY NAME',
      boxWidth: 29,
      choices: { prev: 'Prev page', next: 'Next page', back: 'Back' }
    }
  },

  screens: {
    // SYS 08: Map Warp hex editor.
    mapWarp: {
      labels: {
        title: { row: 4, col: 3, text: 'MAP WARP' },
        word: { row: 6, col: 3, text: 'WORD' },
        areaId: { row: 10, col: 3, text: 'AREA ID ' },
        scene: { row: 12, col: 3, text: 'SCENE ' },
        x: { row: 14, col: 3, text: 'X ' },
        sub: { row: 16, col: 3, text: 'SUB ' },
        controlsDigit: { row: 18, col: 3, text: 'LEFT/RIGHT DIGIT' },
        controlsValue: { row: 20, col: 3, text: 'UP/DOWN VALUE' },
        controlsApply: { row: 22, col: 3, text: 'A APPLY  B BACK' }
      },
      strings: {
        coordsNone: 'N/A  Y N/A',
        coordsY: '  Y '
      },
      layout: {
        valueRow: 8,
        valueCol: 3,
        activeDigitColStart: 4,
        activeDigitColStep: 2
      }
    },

    // SYS 0A: item-slot overlay editor.
    itemOverlay: {
      labels: {
        itemsPrefix: { row: 4, col: 3, text: 'ITEMS ' },
        itemsSuffix: { text: '/11' },
        slotPrefix: { row: 6, col: 3, text: 'SLOT ' },
        idPrefix: { row: 8, col: 3, text: 'ID ' },
        qtyPrefix: { row: 10, col: 3, text: 'QTY ' },
        namePrefix: { row: 12, col: 3, text: 'NAME ' },
        fieldPrefix: { row: 14, col: 3, text: 'FIELD ' },
        fieldId: { text: 'ID' },
        fieldQty: { text: 'QTY' },
        controlsDigit: { row: 16, col: 3, text: 'LEFT/RIGHT' },
        controlsStep: { row: 18, col: 3, text: 'UP/DOWN 1' },
        controlsPage: { row: 20, col: 3, text: 'L/R 10' },
        controlsSaveBack: { row: 22, col: 2, text: 'A SAVE B BACK' }
      },
      strings: {
        emptyName: 'EMPTY'
      }
    },

    // SYS 0C: field-command overlay editor (item/gold/audio/battle rewards).
    fieldCommandPage: {
      labels: {
        title: { row: 4, col: 3, text: 'FIELD COMMANDS' },
        titles: {
          item: { row: 6, col: 3, text: 'ITEM REWARD' },
          gold: { row: 6, col: 3, text: 'GOLD REWARD' },
          audio: { row: 6, col: 3, text: 'AUDIO' },
          battles: { row: 6, col: 3, text: 'BATTLES' }
        },
        word: { row: 8, col: 3, text: 'WORD' },
        itemId: { row: 12, col: 3, text: 'ITEM ID ' },
        itemName: { row: 14, col: 3, text: 'NAME ' },
        itemFlag: { row: 16, col: 3, text: 'FLAG ' },
        gold: { row: 12, col: 3, text: 'GOLD ' },
        jewels: { row: 12, col: 3, text: 'JEWELS ' },
        goldFlag: { row: 14, col: 3, text: 'FLAG ' },
        audioType: { row: 12, col: 3, text: 'TYPE ' },
        audioAlbum: { row: 14, col: 3, text: 'ALBUM ' },
        battleEventType: { row: 12, col: 3, text: 'TYPE EVENT BATTLE' },
        battleNormalType: { row: 12, col: 3, text: 'TYPE NORMAL BATTLE' },
        battleW0: { row: 14, col: 3, text: 'W0 ' },
        controlsRewardRows: [
          { row: 18, col: 3, text: 'L/R DIGIT  U/D VALUE' },
          { row: 20, col: 3, text: 'X RESET FLAG  Y FLAGS' }
        ],
        controlsPlainRows: [
          { row: 18, col: 3, text: 'L/R DIGIT' },
          { row: 20, col: 3, text: 'U/D VALUE' }
        ],
        controlsAudioRows: [
          { row: 20, col: 3, text: 'L/R DIGIT  U/D VALUE' }
        ],
        controlsApply: { row: 22, col: 3, text: 'A APPLY  B BACK' }
      },
      strings: {
        newFlag: 'NEW',
        setFlag: 'SET',
        audioRaw: 'RAW SOUND',
        audioSequence: 'SEQUENCE',
        audioZeroPointer: 'ZERO POINTER',
        audioOutOfBounds: 'OUT OF BOUNDS',
        audioNoTrack: 'NONE',
        battleW1: 'W1 ',
        battleW2: 'W2 '
      },
      layout: {
        valueRow: 10,
        valueCol: 4,
        audioTitle1Row: 16,
        audioTitle1Col: 3,
        audioTitle2Row: 18,
        audioTitle2Col: 3
      }
    },

    // SYS 0F: 0Cxx city-overlay selector. Uses fieldCommandPage control rows.
    cityOverlay: {
      labels: {
        title: { row: 4, col: 3, text: 'FIELD COMMANDS' },
        subtitle: { row: 6, col: 3, text: 'CITY OVERLAY' },
        word: { row: 8, col: 3, text: 'WORD' },
        sndPrefix: { row: 12, col: 3, text: 'SND ' },
        fieldPrefix: { text: ' FIELD ' },
        noTableRow: { row: 12, col: 3, text: 'NO TABLE ROW' },
        branchTable: { row: 14, col: 3, text: 'BRANCH TABLE 78/7F' },
        branchFallback: { row: 14, col: 3, text: 'BRANCH FALLBACK 0FF1' },
        branchSpecialB2C: { row: 14, col: 3, text: 'BRANCH SPECIAL C031' },
        branchSpecialBF0: { row: 14, col: 3, text: 'BRANCH SPECIAL C46D' },
        branchSpecialBF4: { row: 14, col: 3, text: 'BRANCH SPECIAL C4C0' },
        branchSpecialBF8: { row: 14, col: 3, text: 'BRANCH SPECIAL BE9B' },
        branchSpecialBFD: { row: 14, col: 3, text: 'BRANCH SPECIAL BF2C' },
        branchLow: { row: 14, col: 3, text: 'BRANCH LT 40 BA8D' },
        branchMid: { row: 14, col: 3, text: 'BRANCH LT 60 C1C3' },
        branchHigh: { row: 14, col: 3, text: 'BRANCH GE 80 BD77' }
      },
      layout: {
        valueRow: 10,
        valueCol: 4
      }
    },

    // SYS 0D: screen-effect selector.
    screenFx: {
      labels: {
        title: { row: 4, col: 3, text: 'FIELD COMMANDS' },
        subtitle: { row: 6, col: 3, text: 'SCREEN FX' },
        word: { row: 8, col: 3, text: 'WORD' },
        fxPrefix: { row: 12, col: 3, text: 'FX ' },
        fxCountSuffix: { text: '/16' },
        namePrefix: { row: 14, col: 3, text: 'NAME ' },
        controlsSelect: { row: 18, col: 3, text: 'U/D SELECT' },
        controlsApply: { row: 20, col: 3, text: 'A APPLY  B BACK' }
      },
      layout: {
        valueRow: 10,
        valueCol: 4
      }
    },

    // SYS 53: gold/jewel digit editor overlay.
    money: {
      labels: {
        title: { row: 4, col: 3, text: 'DEBUG MENU' },
        subtitle: { row: 6, col: 3, text: 'EDIT MONEY' },
        gold: { row: 8, col: 3, text: 'GOLD ' },
        jewels: { row: 10, col: 3, text: 'JEWELS ' },
        controlsDigit: { row: 12, col: 3, text: 'LEFT/RIGHT DIGIT' },
        controlsValue: { row: 14, col: 3, text: 'UP/DOWN VALUE' },
        controlsSaveBack: { row: 16, col: 3, text: 'A SAVE  B BACK' }
      },
      layout: {
        goldDigits: { row: 8, cols: [8, 9, 10, 11] },
        jewelDigits: { row: 10, cols: [10, 11, 12] }
      }
    },

    // SYS 5A: magic-shop stock preview (header + seven/eight stock rows).
    magicShops: {
      labels: {
        footer: { row: 22, col: 3, text: 'U/D SCHOOL L/R MODE A/B' }
      },
      strings: {
        headerPrefix: 'MAGIC ',
        headerSeparator: ' ',
        basic: 'BASIC ',
        advanced: 'ADVANCED ',
        rowSeparator: ' ',
        levelPrefix: ' L'
      },
      layout: {
        headerRow: 4,
        headerCol: 3,
        rowStart: 6,
        rowStep: 2,
        rowCol: 2
      }
    },

    // SYS 09 mode 08: Walk Thru Walls and Symbol Aggro toggles.
    toggles: {
      labels: {
        title: { row: 4, col: 3, text: 'DEBUG MENU' },
        subtitle: { row: 6, col: 3, text: 'TOGGLES' },
        walkRow: { row: 8, col: 3, text: 'WALK THRU WALLS ' },
        aggroRow: { row: 10, col: 3, text: 'SYMBOL AGGRO ' },
        controlsSelect: { row: 14, col: 3, text: 'UP/DOWN SELECT' },
        controlsValue: { row: 16, col: 3, text: 'LEFT/RIGHT VALUE' },
        controlsChange: { row: 18, col: 3, text: 'A CHANGE  B BACK' }
      },
      strings: {
        on: 'ON',
        off: 'OFF',
        normal: 'NORMAL',
        passive: 'PASSIVE',
        hunt: 'HUNT',
        friendly: 'FRIENDLY'
      }
    },

    // SYS 09 mode 09: Battle Rank editor with world check/reset status.
    battleRank: {
      labels: {
        title: { row: 4, col: 3, text: 'DEBUG MENU' },
        subtitle: { row: 6, col: 3, text: 'BATTLE RANK' },
        rankPrefix: { row: 8, col: 3, text: 'EVENT RANK ' },
        stagePrefix: { row: 10, col: 3, text: 'STAGE ' },
        formationPrefix: { row: 12, col: 3, text: 'FORMATION TIER ' },
        controlsDigit: { row: 16, col: 3, text: 'LEFT/RIGHT DIGIT' },
        controlsValue: { row: 18, col: 3, text: 'UP/DOWN VALUE' },
        controlsSaveCheck: { row: 20, col: 3, text: 'A SAVE  X WORLD CHECK' },
        controlsResetBack: { row: 22, col: 3, text: 'Y WORLD RESET  B BACK' },
        controlsResetNote: { row: 24, col: 3, text: 'RESET REBUILDS NIBBLES' }
      },
      strings: {
        stageSuffix: '/32',
        stageMax: 'MAX',
        tierSuffix: '/15',
        checkPrefix: 'WORLD CHECK ',
        resetPrefix: 'WORLD RESET ',
        statusSeparator: ' TO ',
        checkNotRun: 'WORLD CHECK NOT RUN'
      },
      layout: {
        statusRow: 14,
        statusCol: 3
      }
    },

    // SYS 20: 256-bit reward-flag overview.
    rewardFlags: {
      strings: {
        Title: 'FIELD COMMANDS',
        Flags: 'REWARD FLAGS',
        Page: 'PAGE ',
        PageOf: '/8',
        BitOrder: '  BIT 0 LEFT',
        Low: 'LOW ',
        Bit: ' BIT ',
        New: 'NEW',
        Set: 'SET',
        Item: 'ITEM ',
        Gold: 'GOLD ',
        Jewels: 'JEWELS ',
        NavRow: 'U/D ROW LEFT/RIGHT BIT',
        NavButtons: 'L/R PAGE A TOGGLE B BACK'
      },
      labels: {
        title: { row: 4, col: 3, key: 'Title' },
        subtitle: { row: 6, col: 3, key: 'Flags' },
        page: { row: 8, col: 3, key: 'Page' },
        low: { row: 18, col: 3, key: 'Low' },
        item: { row: 20, col: 3, key: 'Item' },
        gold: { row: 20, col: 13, key: 'Gold' },
        jewels: { row: 20, col: 13, key: 'Jewels' },
        navRow: { row: 22, col: 3, key: 'NavRow' },
        navButtons: { row: 24, col: 3, key: 'NavButtons' }
      },
      layout: {
        rowStart: 10,
        rowStep: 2,
        rowCount: 4,
        rowCol: 3,
        bitColStart: 8,
        bitColStep: 2
      }
    },

    // SYS 09 mode 06: Edit Party roster + stat editor.
    party: {
      strings: {
        pTitle: 'DEBUG MENU',
        pRoster: 'EDIT PARTY',
        pHintList1: 'UP/DN SLOT  A EDIT',
        pHintList2: 'B BACK',
        pSlotPrefix: 'EDIT PARTY SLOT ',
        pFieldId: 'ID  ',
        pFieldHp: 'HP  ',
        pFieldMax: 'MAX ',
        pFieldStr: 'STR ',
        pFieldVit: 'VIT ',
        pFieldDex: 'DEX ',
        pFieldAgi: 'AGI ',
        pFieldInt: 'INT ',
        pFieldWil: 'WIL ',
        pFieldCom: 'COM ',
        pFieldCha: 'CHA ',
        pHintEdit1: 'L/R FIELD  U/D VALUE',
        pHintEdit2: 'A SAVE  B BACK'
      },
      labels: {
        title: { row: 4, col: 3, key: 'pTitle' },
        roster: { row: 6, col: 3, key: 'pRoster' },
        hintList1: { row: 20, col: 3, key: 'pHintList1' },
        hintList2: { row: 22, col: 3, key: 'pHintList2' },
        editSlot: { row: 6, col: 3, key: 'pSlotPrefix' },
        hintEdit1: { row: 20, col: 3, key: 'pHintEdit1' },
        hintEdit2: { row: 22, col: 3, key: 'pHintEdit2' }
      },
      inline: {
        idLabel: 'ID',
        hpLabel: 'HP'
      },
      layout: {
        listRowStart: 8,
        listRowStep: 2,
        listRowCount: 6,
        slotCol: 2,
        nameCol: 4,
        idLabelCol: 13,
        idValueCol: 15,
        hpLabelCol: 18,
        hpValueCol: 20,
        slashCol: 24,
        maxCol: 25
      },
      fields: [
        { index: 0, row: 8, col: 2, key: 'pFieldId', kind: 'byte' },
        { index: 1, row: 10, col: 2, key: 'pFieldHp', kind: 'word' },
        { index: 2, row: 12, col: 2, key: 'pFieldMax', kind: 'word' },
        { index: 3, row: 14, col: 2, key: 'pFieldStr', kind: 'byte' },
        { index: 4, row: 16, col: 2, key: 'pFieldVit', kind: 'byte' },
        { index: 5, row: 18, col: 2, key: 'pFieldDex', kind: 'byte' },
        { index: 6, row: 8, col: 16, key: 'pFieldAgi', kind: 'byte' },
        { index: 7, row: 10, col: 16, key: 'pFieldInt', kind: 'byte' },
        { index: 8, row: 12, col: 16, key: 'pFieldWil', kind: 'byte' },
        { index: 9, row: 14, col: 16, key: 'pFieldCom', kind: 'byte' },
        { index: 10, row: 16, col: 16, key: 'pFieldCha', kind: 'byte' }
      ]
    },

    // SYS 09 mode 07: Edit Magic roster, school list and school editor.
    magic: {
      strings: {
        mTitle: 'DEBUG MENU',
        mRoster: 'EDIT MAGIC',
        mSlotPrefix: 'EDIT MAGIC SLOT ',
        mHintList1: 'UP/DN SLOT  A EDIT',
        mHintList2: 'B BACK',
        mHintSchool1: 'UP/DN SCHOOL  A EDIT',
        mPagePrefix: 'PAGE ',
        mPageSuffix: '/2  CUR/MAX MASK',
        mMaskPrefix: 'MASK ',
        mOn: 'ON',
        mOff: 'OFF',
        mHintEdit1: 'L/R FIELD  U/D VALUE',
        mHintEdit2: 'A SAVE  B BACK'
      },
      labels: {
        title: { row: 4, col: 3, key: 'mTitle' },
        roster: { row: 6, col: 3, key: 'mRoster' },
        hintList1: { row: 20, col: 3, key: 'mHintList1' },
        hintList2: { row: 22, col: 3, key: 'mHintList2' },
        schoolsSlot: { row: 6, col: 3, key: 'mSlotPrefix' },
        hintSchool: { row: 20, col: 3, key: 'mHintSchool1' },
        detailMask: { row: 16, col: 2, key: 'mMaskPrefix' },
        hintEdit1: { row: 20, col: 3, key: 'mHintEdit1' },
        hintEdit2: { row: 22, col: 3, key: 'mHintEdit2' }
      },
      inlineLabels: {
        cur: { row: 6, col: 10, text: 'CUR' },
        max: { row: 6, col: 18, text: 'MAX' }
      },
      inline: {
        idLabel: 'ID',
        schoolSlash: '/'
      },
      layout: {
        rosterRowStart: 8,
        rosterRowStep: 2,
        rosterRowCount: 6,
        rosterSlotCol: 2,
        rosterNameCol: 4,
        rosterIdLabelCol: 13,
        rosterIdValueCol: 15,
        schoolRowStart: 8,
        schoolRowStep: 2,
        schoolRowCount: 5,
        schoolNumberCol: 2,
        schoolNameCol: 5,
        schoolCurCol: 13,
        schoolSlashCol: 16,
        schoolMaxCol: 17,
        schoolMaskCol: 21,
        schoolPageRow: 18,
        schoolPageCol: 2,
        detailSchoolRow: 6,
        detailSchoolCol: 2,
        detailCurValueCol: 14,
        detailMaxValueCol: 22,
        detailSpellRowStart: 8,
        detailSpellRowStep: 2,
        detailSpellCountPerPage: 4,
        detailSpellNumberCol: 3,
        detailSpellNameCol: 5,
        detailSpellStatusCol: 24
      }
    },

    // SYS 0E: World Map setup page, World Unlocks bitfield editor and presets.
    world: {
      strings: {
        fieldCommands: 'FIELD COMMANDS',
        worldMap: 'WORLD MAP',
        worldUnlocks: 'WORLD UNLOCKS',
        regionLabel: 'REGION ',
        regionBits: 'REGION BITS ',
        noRegions: 'NO REGIONS UNLOCKED',
        open: 'OPEN  ',
        openEmpty: 'OPEN  NO TOWN ENTRIES',
        lockedTo: 'LOCKED ',
        entriesSuffix: ' ENTRIES',
        entryLabel: 'ENTRY ',
        noRecord: ' NO RECORD',
        outOfRange: ' OUT OF RANGE',
        wordLabel: 'WORD ',
        controlsRegion: 'L/R REGION  U/D ENTRY',
        controlsOpen: 'A OPEN  X UNLOCKS  B BACK',
        ready: 'READY  A TO OPEN',
        cannotNoRegions: 'CANNOT OPEN NO REGIONS',
        cannotNoEntries: 'CANNOT OPEN NO ENTRIES',
        cannotBadEntry: 'CANNOT OPEN BAD ENTRY',
        cannotHidden: 'CANNOT OPEN ENTRY HIDDEN',
        bitHeader: 'BIT',
        low: 'LOW ',
        high: 'HIGH',
        warnNoRegions: 'WARN NO REGIONS UNLOCKED',
        noTownEntries: 'NO TOWN ENTRIES',
        areaLabel: 'AREA ',
        hex10: '10',
        pageLabel: ' PAGE ',
        pageSuffix: '/3',
        presets: 'PRESETS',
        presetRegionHeader: 'REGION BITS',
        presetAreaHeader: 'AREA BYTES',
        presetSafeRegion: 'SAFE EXCLUDES FAKE LIGAU',
        presetWarnFake: 'INCLUDES FAKE LIGAU',
        presetSafeArea: 'SAFE OMITS 3 BROKEN BITS',
        presetWarnBroken: 'INCLUDES 3 BROKEN BITS',
        presetWarnNoAreas: 'ALL TOWN ENTRIES HIDDEN',
        presetControls1: 'U/D CHOOSE  A APPLY',
        back: 'B BACK',
        unlockControls1: 'LEFT/RIGHT BIT  A TOGGLE',
        unlockControls2: 'L/R TAB  X PRESET  B BACK',
        bitPrefix: ' B',
        on: ' ON',
        off: ' OFF',
        space: ' '
      },
      labels: {
        fieldCommands: { row: 4, col: 3, key: 'fieldCommands' },
        worldMap: { row: 6, col: 3, key: 'worldMap' },
        worldUnlocks: { row: 6, col: 3, key: 'worldUnlocks' },
        mapRegion: { row: 8, col: 3, key: 'regionLabel' },
        mapOpen: { row: 10, col: 3, key: 'open' },
        mapOpenEmpty: { row: 10, col: 3, key: 'openEmpty' },
        mapLocked: { row: 10, col: 3, key: 'lockedTo' },
        mapNoRegions: { row: 10, col: 3, key: 'noRegions' },
        mapEntry: { row: 12, col: 3, key: 'entryLabel' },
        mapWord: { row: 14, col: 3, key: 'wordLabel' },
        mapControlsRegion: { row: 16, col: 3, key: 'controlsRegion' },
        mapControlsOpen: { row: 18, col: 3, key: 'controlsOpen' },
        mapHintReady: { row: 20, col: 3, key: 'ready' },
        mapHintNoRegions: { row: 20, col: 3, key: 'cannotNoRegions' },
        mapHintNoEntries: { row: 20, col: 3, key: 'cannotNoEntries' },
        mapHintBadEntry: { row: 20, col: 3, key: 'cannotBadEntry' },
        mapHintHidden: { row: 20, col: 3, key: 'cannotHidden' },
        unlockRegionBits: { row: 8, col: 3, key: 'regionBits' },
        unlockBitHeader: { row: 10, col: 3, key: 'bitHeader' },
        unlockRegionReadout: { row: 18, col: 3, key: 'regionLabel' },
        unlockArea: { row: 8, col: 3, key: 'areaLabel' },
        unlockControls1: { row: 22, col: 3, key: 'unlockControls1' },
        unlockControls2: { row: 24, col: 3, key: 'unlockControls2' },
        presets: { row: 8, col: 3, key: 'presets' },
        presetRegionHeader: { row: 10, col: 3, key: 'presetRegionHeader' },
        presetAreaHeader: { row: 10, col: 3, key: 'presetAreaHeader' },
        presetWarnNoRegions: { row: 18, col: 3, key: 'warnNoRegions' },
        presetWarnSafeRegion: { row: 18, col: 3, key: 'presetSafeRegion' },
        presetWarnFake: { row: 18, col: 3, key: 'presetWarnFake' },
        presetWarnNoAreas: { row: 18, col: 3, key: 'presetWarnNoAreas' },
        presetWarnSafeArea: { row: 18, col: 3, key: 'presetSafeArea' },
        presetWarnBroken: { row: 18, col: 3, key: 'presetWarnBroken' },
        presetControls1: { row: 22, col: 3, key: 'presetControls1' },
        presetBack: { row: 24, col: 3, key: 'back' }
      },
      layout: {
        unlockRegion: {
          rowLabelCol: 3,
          bitHeaderColStart: 10,
          bitHeaderColStep: 2,
          rows: [
            { byte: 0, row: 12, key: 'low' },
            { byte: 1, row: 14, key: 'high' }
          ],
          bitColStart: 10,
          bitColStep: 2,
          detailRow: 20,
          detailCol: 3
        },
        unlockArea: {
          rowStart: 10,
          rowStep: 2,
          rowCount: 4,
          rowCol: 3,
          bitColStart: 10,
          bitColStep: 2,
          readoutRow: 18,
          readoutCol: 3,
          readoutPrefixKey: 'hex10',
          readoutBitKey: 'bitPrefix',
          detailRow: 20,
          detailCol: 3
        },
        presets: {
          rowStart: 12,
          rowStep: 2,
          rowCount: 3,
          rowCol: 5
        }
      }
    }
  }
};
