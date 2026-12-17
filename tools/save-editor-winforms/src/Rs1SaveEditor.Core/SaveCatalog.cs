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

    static SaveCatalog()
    {
        ItemTable = LoadItemNames();
        CharacterTable = LoadCharacters();
        var glyphs = LoadGlyphs();
        KanaGlyphs = glyphs.Kana;
        DigitGlyphs = glyphs.Digits;
        KanjiGlyphs = glyphs.Kanji;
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

    private static JsonDocument LoadResource(string resourceName)
    {
        var assembly = typeof(SaveCatalog).Assembly;
        using var stream = assembly.GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"Embedded save-editor catalog resource is missing: {resourceName}");
        return JsonDocument.Parse(stream);
    }
}
