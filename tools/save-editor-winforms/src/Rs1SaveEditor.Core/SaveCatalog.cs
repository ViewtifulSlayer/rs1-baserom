using System.Globalization;
using System.Text;
using System.Text.Json;

namespace Rs1SaveEditor.Core;

public sealed record CharacterInfo(
    int Id,
    string Hex,
    string? Name,
    string? JapaneseName,
    string? Role,
    bool Empty);

public sealed record SpellInfo(
    int Id,
    int Element,
    int Bit,
    byte BitMask,
    string Name,
    string? JapaneseName);

public sealed record MagicPairInfo(int Column, string FirstElement, string SecondElement);

public sealed record MagicElementInfo(int Id, string Name, IReadOnlyList<SpellInfo> Spells);

public sealed record ItemNameInfo(int Id, string? Name, string? JapaneseName);

public sealed record ItemCategoryInfo(string Id, string Label);

public sealed record ItemEntryInfo(
    int Id,
    string Label,
    string Name,
    string JapaneseName,
    string Category,
    string SearchText);

public sealed record FieldMapInfo(ushort Word, string Name, string? Qualifier, string Note);

public sealed record RegionUnlockInfo(int Bit, ushort Mask, string Name);

public sealed record RegionUnlockPresetInfo(string Id, string Name, string Description, ushort Value);

public sealed record AreaConditionBitInfo(
    int Bit,
    byte Mask,
    string Name,
    bool Broken = false,
    bool Empty = false,
    string Warning = "");

public sealed record AreaConditionByteInfo(
    int Index,
    int Offset,
    ushort Wram,
    string Name,
    string Ids,
    IReadOnlyList<AreaConditionBitInfo> Bits);

public sealed record AreaConditionPresetInfo(
    string Id,
    string Name,
    string Description,
    IReadOnlyList<byte> Values);

public sealed record AreaNameInfo(int Id, string Label, string En, string Jp);

public static class SaveCatalog
{
    public const int CharacterCount = SaveLayout.CharacterTableCount;
    public const int ElementCount = 10;
    public const int SpellsPerElement = 8;
    public const int SpellSlotBase = 256;
    public const int ItemSlotCount = 256;

    private const string NameTableResource = "Rs1SaveEditor.Core.Data.item-technique-names.json";
    private const string CharacterSeedResource = "Rs1SaveEditor.Core.Data.character-seed.json";
    private const string GlyphTableResource = "Rs1SaveEditor.Core.Data.rs1-kana-kanji.json";
    private const string AreaNamesResource = "Rs1SaveEditor.Core.Data.area-names.csv";

    public static readonly IReadOnlyList<string> StatLabels = new[]
    {
        "Strength", "Vitality", "Dexterity", "Agility",
        "Intelligence", "Willpower", "Compassion", "Charisma"
    };

    public static readonly IReadOnlyList<string> ArmorLabels = new[]
    {
        "Head", "Body", "Arms", "Feet", "Neck", "Finger", "Shield"
    };

    public static readonly IReadOnlyList<string> ElementNames = new[]
    {
        "Fire", "Water", "Earth", "Wind", "Light",
        "Dark", "Evil", "Spirit", "Sorcery", "Mirage"
    };

    public static readonly IReadOnlyList<MagicPairInfo> MagicPairs = new[]
    {
        new MagicPairInfo(0, "Fire", "Water"),
        new MagicPairInfo(1, "Earth", "Wind"),
        new MagicPairInfo(2, "Light", "Dark"),
        new MagicPairInfo(3, "Evil", "Spirit"),
        new MagicPairInfo(4, "Sorcery", "Mirage")
    };

    // Verified 16-bit field-map words plus sentinel words observed in the audited
    // fixtures; matches FIELD_MAPS in tools/save-editor/catalog.mjs.
    public static readonly IReadOnlyList<FieldMapInfo> FieldMaps = new[]
    {
        new FieldMapInfo(0x0612, "Crystal City", "field state", "Crystal City field states hold 0x0612 with $1681 = 0F (RUNBOOK 5.26)."),
        new FieldMapInfo(0x0762, "Frontier", "EN map-screen state", "EN Frontier map-screen state holds 0x0762 with $1681 = 08 (RUNBOOK 5.26)."),
        new FieldMapInfo(0x080C, "Frontier", "JP map-screen state", "JP Frontier map-screen state holds 0x080C with $1681 = 08 (RUNBOOK 5.26)."),
        new FieldMapInfo(0x07A3, "Valhalland", "EN capture", "EN Valhalland capture holds 0x07A3 with $1681 = 0C (RUNBOOK 5.26)."),
        new FieldMapInfo(0x081D, "Valhalland", "JP capture", "JP Valhalland capture holds 0x081D with $1681 = 0C (RUNBOOK 5.26)."),
        new FieldMapInfo(0x0800, "Unused vehicle sentinel", "observed at 127,127", "Hawke slot 3 stores 0x0800 at (127,127) as an unused vehicle-record sentinel."),
        new FieldMapInfo(0x08FE, "Vehicle init sentinel", "initializer value", "The initializer at $01:82B6 writes 0x08FE and (0x38+i, 0x40) to all four vehicle records.")
    };

    // Region unlock bits at slot+0x89D; names follow RUNBOOK 5.23 and REGION_UNLOCK_BITS
    // in tools/save-editor/catalog.mjs.
    public static readonly IReadOnlyList<RegionUnlockInfo> RegionUnlockBits = new[]
    {
        new RegionUnlockInfo(0, 0x0001, "East Bafal"),
        new RegionUnlockInfo(1, 0x0002, "West Bafal"),
        new RegionUnlockInfo(2, 0x0004, "Coral Sea"),
        new RegionUnlockInfo(3, 0x0008, "Walon Isle"),
        new RegionUnlockInfo(4, 0x0010, "Ligau Isle (real)"),
        new RegionUnlockInfo(5, 0x0020, "Ligau Isle (alias, map 5)"),
        new RegionUnlockInfo(6, 0x0040, "Ligau Isle (alias, map 6)"),
        new RegionUnlockInfo(7, 0x0080, "Ligau Isle (alias, map 7)"),
        new RegionUnlockInfo(8, 0x0100, "Frontier"),
        new RegionUnlockInfo(9, 0x0200, "Kjaraht"),
        new RegionUnlockInfo(10, 0x0400, "Ligau Isle (fake)"),
        new RegionUnlockInfo(11, 0x0800, "Knights Dominion"),
        new RegionUnlockInfo(12, 0x1000, "Valhalland"),
        new RegionUnlockInfo(13, 0x2000, "Northpoint"),
        new RegionUnlockInfo(14, 0x4000, "North Rosalia"),
        new RegionUnlockInfo(15, 0x8000, "South Rosalia")
    };

    public static readonly IReadOnlyList<RegionUnlockPresetInfo> RegionUnlockPresets = new[]
    {
        new RegionUnlockPresetInfo(
            "safe",
            "Safe maps",
            "$109D=$1F, $109E=$FB: all real world maps, excluding fake Ligau (bit 10) and alias bits 5-7.",
            0xFB1F),
        new RegionUnlockPresetInfo(
            "all",
            "All maps",
            "$109D=$1F, $109E=$FF: includes fake Ligau (bit 10); alias bits 5-7 remain clear.",
            0xFF1F),
        new RegionUnlockPresetInfo(
            "none",
            "None",
            "Clear all 16 region-unlock bits ($0000).",
            0)
    };

    // Ten area-condition bytes at slot+0x89F..0x8A8 ($7E:109F-$10A8), each carrying
    // four bits for an even country id (high nibble) and four for the next odd id
    // (low nibble). Names, masks and warnings match AREA_CONDITION_BYTES in
    // tools/save-editor/catalog.mjs / RUNBOOK 5.23.
    public static readonly IReadOnlyList<AreaConditionByteInfo> AreaConditionBytes = new[]
    {
        new AreaConditionByteInfo(
            0, 0x89F, 0x109F, "Frontier Locations", "4/5",
            new[]
            {
                AreaBit(0, "Village (North)"), AreaBit(1, "Weston"), AreaBit(2, "Vampire"), AreaBit(3, "New Road"),
                AreaBit(4, "Jewel Beast"), AreaBit(5, "Cave"), AreaBit(6, "Dungeon"), AreaBit(7, "Village (East)")
            }),
        new AreaConditionByteInfo(
            1, 0x8A0, 0x10A0, "Kjaraht Locations", "6/7",
            new[]
            {
                AreaBit(0, "Tarmitta"), AreaBit(1, "Assassins' Guild"), AreaBit(2, "Lake Malar"), EmptyAreaBit(3),
                AreaBit(4, "To Frontier"), AreaBit(5, "Estamir (South)"),
                BrokenAreaBit(6, "Doradol", "Broken location: dispatches to a script with no destination (black screen/softlock)."),
                AreaBit(7, "Copper Pass")
            }),
        new AreaConditionByteInfo(
            2, 0x8A1, 0x10A1, "Knights Dominion Locations", "8/9",
            new[]
            {
                AreaBit(0, "Constance"), AreaBit(1, "Eugenstadt"), AreaBit(2, "Theodore"), AreaBit(3, "To Valhalland"),
                AreaBit(4, "Copper Pass"), AreaBit(5, "Mirsaburg"), AreaBit(6, "Monsters"), AreaBit(7, "Weiserheim")
            }),
        new AreaConditionByteInfo(
            3, 0x8A2, 0x10A2, "North Rosalia Locations", "10/11",
            new[]
            {
                AreaBit(0, "To Northpoint"), AreaBit(1, "Kaklim Desert (South)"),
                AreaBit(2, "Old Castle"), AreaBit(3, "Uro"),
                AreaBit(4, "Northpoint"), AreaBit(5, "Kaklim Desert (North)"), AreaBit(6, "To Rosalia"),
                UnusedAreaBit(7)
            }),
        new AreaConditionByteInfo(
            4, 0x8A3, 0x10A3, "South Rosalia Locations", "12/13",
            new[]
            {
                AreaBit(0, "Steppes of Galessa (South)"), AreaBit(1, "Mt. Scurve"),
                AreaBit(2, "Crystal City"), AreaBit(3, "Crystal Lake"),
                AreaBit(4, "Steppes of Galessa (North)"),
                UnusedAreaBit(5), UnusedAreaBit(6), UnusedAreaBit(7)
            }),
        new AreaConditionByteInfo(
            5, 0x8A4, 0x10A4, "East Bafal / South Rosalia Locations", "14/15",
            new[]
            {
                AreaBit(0, "Melvir"), AreaBit(1, "To Loban"), AreaBit(2, "Mazewood"), AreaBit(3, "Aurefont"),
                AreaBit(4, "Altours"), AreaBit(5, "Isthmus"), AreaBit(6, "Yeoville"), AreaBit(7, "Estamir (North)")
            }),
        new AreaConditionByteInfo(
            6, 0x8A5, 0x10A5, "West Bafal Locations", "16/17",
            new[]
            {
                AreaBit(0, "To Isthmus"), AreaBit(1, "To Melvir"), AreaBit(2, "Loban"),
                AreaBit(3, "Bayre Plateau (West)"), AreaBit(4, "Bayre Plateau (East)"),
                UnusedAreaBit(5), UnusedAreaBit(6), UnusedAreaBit(7)
            }),
        new AreaConditionByteInfo(
            7, 0x8A6, 0x10A6, "Coral Sea / West Bafal Locations", "18/19",
            new[]
            {
                AreaBit(0, "Walon Isle"), AreaBit(1, "Pirate Coast"), AreaBit(2, "Coral Sea"), AreaBit(3, "Mask Isle"),
                AreaBit(4, "Bruelle"),
                BrokenAreaBit(5, "Iron Rock", "Hidden/unsafe location: entering alone can bug and triggers Barbara's ending."),
                UnusedAreaBit(6), UnusedAreaBit(7)
            }),
        new AreaConditionByteInfo(
            8, 0x8A7, 0x10A7, "Walon Isle / Coral Sea Locations", "20/21",
            new[]
            {
                AreaBit(0, "Godongo"), AreaBit(1, "Jungle"), AreaBit(2, "Oapu"), AreaBit(3, "To Coral Sea"),
                BrokenAreaBit(4, "Kant Isle", "Broken location: dispatches to a screen-off script, not a map load (softlock)."),
                AreaBit(5, "To Melvir"), AreaBit(6, "To Ligau Isle"), UnusedAreaBit(7)
            }),
        new AreaConditionByteInfo(
            9, 0x8A8, 0x10A8, "Ligau Isle Locations", "22/23",
            new[]
            {
                EmptyAreaBit(0), EmptyAreaBit(1), EmptyAreaBit(2), EmptyAreaBit(3),
                AreaBit(4, "To Coral Sea"), AreaBit(5, "Jelton"), AreaBit(6, "Mt. Tomae"), AreaBit(7, "Plains")
            })
    };

    public static readonly IReadOnlyList<AreaConditionPresetInfo> AreaConditionPresets = new[]
    {
        new AreaConditionPresetInfo(
            "safe",
            "Safe areas",
            "Corrected safe-area values: $109F=$FF, $10A0=$37, $10A1=$EF, $10A2=$7F, $10A3=$1F, $10A4=$FF, $10A5=$1F, $10A6=$1F, $10A7=$6F, $10A8=$F0. Excludes broken Doradol, Iron Rock and Kant Isle, the empty bits, and Copper Pass.",
            new byte[] { 0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0 }),
        new AreaConditionPresetInfo(
            "all",
            "All areas",
            "Set all ten bytes to 0xFF, including the three broken location bits and the unused/empty bits.",
            new byte[] { 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF }),
        new AreaConditionPresetInfo(
            "none",
            "None",
            "Clear all ten area-condition bytes ($00).",
            new byte[] { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 })
    };

    public static readonly IReadOnlyList<string> VehicleNames = new[]
    {
        "Walk", "Horse", "Wagon", "Ship", "Lady Luck"
    };

    // Coarse item-picker categories, derived from the documented name-table ID ranges
    // in RUNBOOK 5.x (weapon slots, consumables, armor, key items/locations). Matches
    // ITEM_CATEGORIES / itemCategoryFor in tools/save-editor/catalog.mjs.
    public static readonly IReadOnlyList<ItemCategoryInfo> ItemCategories = new[]
    {
        new ItemCategoryInfo("weapons", "Weapons & Shields (0-41)"),
        new ItemCategoryInfo("armor", "Armor & Accessories (128-176)"),
        new ItemCategoryInfo("items", "Items & Consumables (64-89)"),
        new ItemCategoryInfo("keyItems", "Gems & Key Items (224-239)"),
        new ItemCategoryInfo("techniques", "Techniques & Enemy Skills (42-63, 90-127)"),
        new ItemCategoryInfo("locations", "Locations, Labels & Other (177-223, 240-254)"),
        new ItemCategoryInfo("empty", "Empty (255)")
    };

    private static readonly CharacterInfo[] CharacterTable;
    private static readonly MagicElementInfo[] ElementTable;
    private static readonly ItemNameInfo[] ItemTable;
    private static readonly string?[] KanaGlyphs;
    private static readonly string?[] DigitGlyphs;
    private static readonly string?[] KanjiGlyphs;
    private static readonly string[] ItemLabelTable;
    private static readonly ItemEntryInfo[] ItemEntryTable;
    private static readonly string[] CharacterLabelTable;
    private static readonly AreaNameInfo[] AreaNameTable;
    private static readonly Dictionary<int, AreaNameInfo> AreaNameById;

    static SaveCatalog()
    {
        ItemTable = LoadItemNames();
        CharacterTable = LoadCharacters();
        var glyphs = LoadGlyphs();
        KanaGlyphs = glyphs.Kana;
        DigitGlyphs = glyphs.Digits;
        KanjiGlyphs = glyphs.Kanji;
        AreaNameTable = LoadAreaNames();
        AreaNameById = AreaNameTable.ToDictionary(entry => entry.Id);
        ElementTable = BuildElements(ItemTable);
        ItemLabelTable = Enumerable.Range(0, ItemSlotCount)
            .Select(id => $"{id} - {ItemName(id)}")
            .ToArray();
        ItemEntryTable = BuildItemEntries();
        CharacterLabelTable = Enumerable.Range(0, CharacterCount)
            .Select(CharacterLabel)
            .ToArray();
    }

    public static IReadOnlyList<CharacterInfo> Characters => CharacterTable;
    public static IReadOnlyList<MagicElementInfo> Elements => ElementTable;
    public static IReadOnlyList<string> ItemLabels => ItemLabelTable;
    public static IReadOnlyList<ItemEntryInfo> ItemEntries => ItemEntryTable;
    public static IReadOnlyList<string> CharacterLabels => CharacterLabelTable;
    public static IReadOnlyList<AreaNameInfo> AreaNames => AreaNameTable;

    public static CharacterInfo? CharacterFor(int id)
    {
        return id >= 0 && id < CharacterTable.Length ? CharacterTable[id] : null;
    }

    public static string CharacterLabel(int id)
    {
        var info = CharacterFor(id);
        if (info is null)
        {
            return $"0x{id:X2} - (blank table slot)";
        }
        var name = info.Name ?? "(blank table slot)";
        var role = string.IsNullOrEmpty(info.Role) ? "" : $" ({info.Role})";
        return $"{info.Hex} - {name}{role}";
    }

    public static string ItemName(int id)
    {
        if (id == 255)
        {
            return "Empty (0xFF)";
        }
        if (id < 0 || id >= ItemTable.Length)
        {
            return "(unnamed)";
        }
        var entry = ItemTable[id];
        return entry.Name ?? entry.JapaneseName ?? "(unnamed)";
    }

    public static string ItemLabel(int id)
    {
        return id >= 0 && id < ItemLabelTable.Length ? ItemLabelTable[id] : $"{id} - (unnamed)";
    }

    public static string? ItemCategoryFor(int id)
    {
        if (id < 0 || id > 255)
        {
            return null;
        }
        if (id <= 41)
        {
            return "weapons";
        }
        if (id <= 63)
        {
            return "techniques";
        }
        if (id <= 89)
        {
            return "items";
        }
        if (id <= 127)
        {
            return "techniques";
        }
        if (id <= 176)
        {
            return "armor";
        }
        if (id <= 223)
        {
            return "locations";
        }
        if (id <= 239)
        {
            return "keyItems";
        }
        if (id <= 254)
        {
            return "locations";
        }
        return "empty";
    }

    public static ItemEntryInfo? ItemEntryFor(int id)
    {
        return id >= 0 && id < ItemEntryTable.Length ? ItemEntryTable[id] : null;
    }

    public static MagicPairInfo MagicPairForColumn(int column)
    {
        return MagicPairs[column];
    }

    public static MagicElementInfo ElementForColumn(int column, int stored)
    {
        return ElementTable[column * 2 + (stored != 0 ? 1 : 0)];
    }

    public static IReadOnlyList<SpellInfo> SpellsForElement(int element)
    {
        return ElementTable[element].Spells;
    }

    public static FieldMapInfo? FieldMapFor(int word)
    {
        foreach (var entry in FieldMaps)
        {
            if (entry.Word == word)
            {
                return entry;
            }
        }
        return null;
    }

    public static string FieldMapText(ushort word)
    {
        if (word == 0)
        {
            return "0x0000 (unset)";
        }
        var entry = FieldMapFor(word);
        if (entry is null)
        {
            return $"0x{word:X4} [unverified]";
        }
        var qualifier = string.IsNullOrEmpty(entry.Qualifier) ? "" : $" ({entry.Qualifier})";
        return $"0x{word:X4} [{entry.Name}{qualifier}]";
    }

    public static string RegionSummary(ushort word)
    {
        var names = RegionUnlockBits
            .Where(entry => (word & entry.Mask) != 0)
            .Select(entry => entry.Name)
            .ToArray();
        return names.Length == 0 ? $"0x{word:X4} (none)" : $"0x{word:X4} [{string.Join(", ", names)}]";
    }

    public static string RegionUnlockNamesText(ushort word)
    {
        var names = RegionUnlockBits
            .Where(entry => (word & entry.Mask) != 0)
            .Select(entry => entry.Name)
            .ToArray();
        return names.Length == 0 ? "none" : string.Join(", ", names);
    }

    public static IReadOnlyList<AreaConditionBitInfo> AreaConditionWarnings(int byteIndex, byte value)
    {
        if (byteIndex < 0 || byteIndex >= AreaConditionBytes.Count)
        {
            return Array.Empty<AreaConditionBitInfo>();
        }
        return AreaConditionBytes[byteIndex].Bits
            .Where(entry => entry.Broken && (value & entry.Mask) != 0)
            .ToArray();
    }

    private static AreaConditionBitInfo AreaBit(int bit, string name)
    {
        return new AreaConditionBitInfo(bit, (byte)(1 << bit), name);
    }

    private static AreaConditionBitInfo BrokenAreaBit(int bit, string name, string warning)
    {
        return new AreaConditionBitInfo(bit, (byte)(1 << bit), name, Broken: true, Warning: warning);
    }

    private static AreaConditionBitInfo EmptyAreaBit(int bit)
    {
        return new AreaConditionBitInfo(bit, (byte)(1 << bit), "(empty)", Empty: true);
    }

    private static AreaConditionBitInfo UnusedAreaBit(int bit)
    {
        return new AreaConditionBitInfo(bit, (byte)(1 << bit), "(unused)", Empty: true);
    }

    public static AreaNameInfo? AreaNameFor(int id)
    {
        return id >= 0 && id < 256 && AreaNameById.TryGetValue(id, out var entry) ? entry : null;
    }

    public static string AreaNameText(byte id)
    {
        var entry = AreaNameFor(id);
        if (entry is not null)
        {
            return $"0x{id:X2} [{entry.En} / {entry.Jp}]";
        }
        if (id >= 0x45 && id <= 0x4C)
        {
            return $"0x{id:X2} [blank area-name id]";
        }
        return $"0x{id:X2} [non-area string id]";
    }

    public static string AreaNameSummaryText(byte id)
    {
        var entry = AreaNameFor(id);
        if (entry is not null)
        {
            return $"{entry.En} / {entry.Jp} (0x{id:X2})";
        }
        if (id >= 0x45 && id <= 0x4C)
        {
            return $"blank save-screen label id 0x{id:X2}";
        }
        return $"non-area string id 0x{id:X2}";
    }

    public static string AreaNameOptionText(AreaNameInfo entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        return $"{entry.En} / {entry.Jp} - 0x{entry.Id:X2}";
    }

    public static string AreaNameStatusText(byte id)
    {
        var entry = AreaNameFor(id);
        if (entry is not null)
        {
            return $"Display-only save-screen label: {entry.En} / {entry.Jp} (0x{id:X2}). Does not change location.";
        }
        if (id >= 0x45 && id <= 0x4C)
        {
            return $"Blank save-screen label id 0x{id:X2}; the save screen has no name for this id.";
        }
        return $"Non-area string id 0x{id:X2}; shared class or description string (display only).";
    }

    public static string VehicleName(int id)
    {
        return id >= 0 && id < VehicleNames.Count ? VehicleNames[id] : $"Unknown vehicle {id}";
    }

    public static string RawItemName(int id)
    {
        if (id == 255)
        {
            return "Empty";
        }
        if (id < 0 || id >= ItemTable.Length)
        {
            return $"Item {id}";
        }
        var entry = ItemTable[id];
        if (!string.IsNullOrEmpty(entry.Name))
        {
            return entry.Name!;
        }
        if (!string.IsNullOrEmpty(entry.JapaneseName))
        {
            return entry.JapaneseName!;
        }
        return $"Item {id}";
    }

    public static string DecodeName(IReadOnlyList<byte> codes)
    {
        if (codes.Count == 0)
        {
            return "";
        }
        var builder = new StringBuilder();
        var index = 0;
        while (index < codes.Count)
        {
            int code = codes[index];
            if (code == 0x00 || code == 0xFF)
            {
                break;
            }
            if (code == 0x3F)
            {
                if (index + 1 < codes.Count)
                {
                    int kanjiIndex = codes[index + 1];
                    builder.Append(KanjiGlyphs[kanjiIndex] ?? $"[3F {kanjiIndex:X2}]");
                    index += 2;
                }
                else
                {
                    builder.Append("[3F]");
                    index += 1;
                }
            }
            else
            {
                var glyph = KanaGlyphs[code] ?? DigitGlyphs[code];
                builder.Append(glyph ?? $"[{code:X2}]");
                index += 1;
            }
        }
        return builder.ToString();
    }

    private static ItemNameInfo[] LoadItemNames()
    {
        using var document = LoadResource(NameTableResource);
        var table = new ItemNameInfo[504];
        for (var index = 0; index < table.Length; index += 1)
        {
            table[index] = new ItemNameInfo(index, null, null);
        }
        var slots = document.RootElement.GetProperty("slots");
        foreach (var slot in slots.EnumerateArray())
        {
            if (!slot.TryGetProperty("slot", out var idElement) || !idElement.TryGetInt32(out var id))
            {
                continue;
            }
            if (id < 0 || id >= table.Length)
            {
                continue;
            }
            table[id] = new ItemNameInfo(id, ReadString(slot, "en"), ReadString(slot, "text"));
        }
        return table;
    }

    private static CharacterInfo[] LoadCharacters()
    {
        using var document = LoadResource(CharacterSeedResource);
        var table = new CharacterInfo[CharacterCount];
        for (var index = 0; index < table.Length; index += 1)
        {
            table[index] = new CharacterInfo(index, $"0x{index:X2}", null, null, "blank", true);
        }
        var records = document.RootElement.GetProperty("records");
        foreach (var record in records.EnumerateArray())
        {
            var id = ParseId(record);
            if (id is null || id < 0 || id >= CharacterCount)
            {
                continue;
            }
            var name = ReadString(record, "nameEn");
            var nameJp = ReadString(record, "nameJp");
            var role = ReadString(record, "role");
            table[id.Value] = new CharacterInfo(
                id.Value,
                $"0x{id.Value:X2}",
                name,
                nameJp,
                role,
                string.IsNullOrEmpty(name));
        }
        return table;
    }

    private static (string?[] Kana, string?[] Digits, string?[] Kanji) LoadGlyphs()
    {
        using var document = LoadResource(GlyphTableResource);
        return (
            LoadGlyphTable(document.RootElement, "kana"),
            LoadGlyphTable(document.RootElement, "digits"),
            LoadGlyphTable(document.RootElement, "kanji"));
    }

    private static string?[] LoadGlyphTable(JsonElement root, string propertyName)
    {
        var table = new string?[256];
        if (!root.TryGetProperty(propertyName, out var source) || source.ValueKind != JsonValueKind.Object)
        {
            return table;
        }
        foreach (var property in source.EnumerateObject())
        {
            if (property.Value.ValueKind != JsonValueKind.String || !TryParseGlyphCode(property.Name, out var code))
            {
                continue;
            }
            if (code >= 0 && code < table.Length)
            {
                table[code] = property.Value.GetString();
            }
        }
        return table;
    }

    private static ItemEntryInfo[] BuildItemEntries()
    {
        var entries = new ItemEntryInfo[ItemSlotCount];
        for (var id = 0; id < entries.Length; id += 1)
        {
            var empty = id == 255;
            var tableEntry = id < ItemTable.Length ? ItemTable[id] : null;
            var japanese = empty ? string.Empty : tableEntry?.JapaneseName ?? string.Empty;
            var english = empty ? string.Empty : tableEntry?.Name ?? string.Empty;
            entries[id] = new ItemEntryInfo(
                id,
                ItemLabel(id),
                ItemName(id),
                japanese,
                ItemCategoryFor(id) ?? "locations",
                $"{id} {english} {japanese}".Trim().ToLowerInvariant());
        }
        return entries;
    }

    private static MagicElementInfo[] BuildElements(ItemNameInfo[] items)
    {
        var elements = new MagicElementInfo[ElementCount];
        for (var element = 0; element < ElementCount; element += 1)
        {
            var spells = new SpellInfo[SpellsPerElement];
            for (var bit = 0; bit < SpellsPerElement; bit += 1)
            {
                var id = SpellSlotBase + element * SpellsPerElement + bit;
                var entry = id >= 0 && id < items.Length ? items[id] : null;
                var name = entry?.Name ?? entry?.JapaneseName ?? $"Unused slot {id}";
                spells[bit] = new SpellInfo(
                    id,
                    element,
                    bit,
                    (byte)(1 << bit),
                    name,
                    entry?.JapaneseName);
            }
            elements[element] = new MagicElementInfo(element, ElementNames[element], spells);
        }
        return elements;
    }

    private static int? ParseId(JsonElement record)
    {
        if (!record.TryGetProperty("id", out var idElement))
        {
            return null;
        }
        if (idElement.ValueKind == JsonValueKind.Number && idElement.TryGetInt32(out var numeric))
        {
            return numeric;
        }
        if (idElement.ValueKind != JsonValueKind.String)
        {
            return null;
        }
        var text = idElement.GetString();
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }
        if (text.StartsWith("0x", StringComparison.OrdinalIgnoreCase)
            && int.TryParse(text[2..], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var hex))
        {
            return hex;
        }
        return int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value)
            ? value
            : null;
    }

    private static bool TryParseGlyphCode(string key, out int code)
    {
        if (key.StartsWith("0x", StringComparison.OrdinalIgnoreCase))
        {
            return int.TryParse(key[2..], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out code);
        }
        return int.TryParse(key, NumberStyles.Integer, CultureInfo.InvariantCulture, out code);
    }

    private static string? ReadString(JsonElement element, string propertyName)
    {
        return element.TryGetProperty(propertyName, out var property)
            && property.ValueKind == JsonValueKind.String
            ? property.GetString()
            : null;
    }

    private static AreaNameInfo[] LoadAreaNames()
    {
        var assembly = typeof(SaveCatalog).Assembly;
        using var stream = assembly.GetManifestResourceStream(AreaNamesResource)
            ?? throw new InvalidOperationException($"Embedded save-editor catalog resource is missing: {AreaNamesResource}");
        using var reader = new StreamReader(stream, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
        var entries = new List<AreaNameInfo>();
        var header = reader.ReadLine();
        if (header is null)
        {
            return Array.Empty<AreaNameInfo>();
        }
        string? line;
        while ((line = reader.ReadLine()) is not null)
        {
            if (line.Length == 0)
            {
                continue;
            }
            var fields = ParseCsvLine(line);
            if (fields.Count < 4 || !int.TryParse(fields[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var id))
            {
                continue;
            }
            if (id < 0 || id >= 256)
            {
                continue;
            }
            entries.Add(new AreaNameInfo(id, fields[1], fields[2], fields[3]));
        }
        entries.Sort((left, right) => left.Id.CompareTo(right.Id));
        return entries.ToArray();
    }

    private static List<string> ParseCsvLine(string line)
    {
        var fields = new List<string>();
        var current = new StringBuilder();
        var quoted = false;
        for (var index = 0; index < line.Length; index += 1)
        {
            var character = line[index];
            if (quoted)
            {
                if (character == '"')
                {
                    if (index + 1 < line.Length && line[index + 1] == '"')
                    {
                        current.Append('"');
                        index += 1;
                    }
                    else
                    {
                        quoted = false;
                    }
                }
                else
                {
                    current.Append(character);
                }
            }
            else if (character == '"')
            {
                quoted = true;
            }
            else if (character == ',')
            {
                fields.Add(current.ToString());
                current.Clear();
            }
            else
            {
                current.Append(character);
            }
        }
        fields.Add(current.ToString());
        return fields;
    }

    private static JsonDocument LoadResource(string resourceName)
    {
        var assembly = typeof(SaveCatalog).Assembly;
        using var stream = assembly.GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"Embedded save-editor catalog resource is missing: {resourceName}");
        return JsonDocument.Parse(stream);
    }
}
