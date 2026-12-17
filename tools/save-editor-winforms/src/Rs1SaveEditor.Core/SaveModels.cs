namespace Rs1SaveEditor.Core;

public sealed record ChecksumInfo(ushort Stored, ushort Computed, bool Ok);

public class MemberBody
{
    public byte CharacterId { get; set; }
    public byte SexHand { get; set; }
    public ushort StatusWord { get; set; }
    public ushort Hp { get; set; }
    public ushort MaxHp { get; set; }
    public ushort ReservedWord { get; set; }
    public ushort StateGate { get; set; }
    public byte[] Stats { get; set; } = new byte[SaveLayout.StatsCount];
    public byte[] Armor { get; set; } = new byte[SaveLayout.ArmorCount];
    public byte ArmorLead { get; set; }
    public byte[] ArmorAux { get; set; } = new byte[SaveLayout.ArmorCount];
    public WeaponSlot[] Weapons { get; set; } = CreateWeapons();
    public MagicColumn[] Magic { get; set; } = CreateMagic();
    public byte Wp { get; set; }
    public byte MaxWp { get; set; }

    private static WeaponSlot[] CreateWeapons()
    {
        var result = new WeaponSlot[SaveLayout.WeaponCount];
        for (var index = 0; index < result.Length; index += 1) result[index] = new WeaponSlot();
        return result;
    }

    private static MagicColumn[] CreateMagic()
    {
        var result = new MagicColumn[SaveLayout.MagicColumnCount];
        for (var index = 0; index < result.Length; index += 1) result[index] = new MagicColumn();
        return result;
    }
}

public sealed class PartyMember : MemberBody
{
    public byte[] Name { get; set; } = new byte[SaveLayout.NameLength];
}

public sealed class WeaponSlot
{
    public byte Id { get; set; }
    public byte Uses { get; set; }
}

public sealed class MagicColumn
{
    public byte Stored { get; set; }
    public byte Current { get; set; }
    public byte Max { get; set; }
    public byte Mask { get; set; }
}

public sealed class InventoryItem
{
    public byte Id { get; set; }
    public byte Qty { get; set; }
}

public sealed class VehicleRecord
{
    public ushort MapWord { get; set; }
    public byte CoordX { get; set; }
    public byte CoordY { get; set; }
}

public sealed class WorldData
{
    public byte[] Formation { get; set; } = new byte[SaveLayout.FormationCount];
    public byte PartyCount { get; set; }
    public ushort Gold { get; set; }
    public byte Jewels { get; set; }
    public ushort MapWord { get; set; }
    public byte CoordX { get; set; }
    public byte CoordY { get; set; }
    public VehicleRecord[] VehicleRecords { get; set; } = CreateVehicleRecords();
    public byte VehicleCompanion { get; set; }
    public byte CurrentVehicle { get; set; }
    public ushort RegionUnlocked { get; set; }
    public byte[] AreaConditions { get; set; } = new byte[SaveLayout.AreaConditionCount];
    public ushort PreviousMapWord { get; set; }
    public byte PreviousCoordX { get; set; }
    public byte PreviousCoordY { get; set; }
    public byte MessageSpeed { get; set; }
    public byte AreaNameId { get; set; }
    public ushort EventRank { get; set; }
    public byte Facing { get; set; }
    public byte Speed { get; set; }

    private static VehicleRecord[] CreateVehicleRecords()
    {
        var result = new VehicleRecord[SaveLayout.VehicleRecordCount];
        for (var index = 0; index < result.Length; index += 1) result[index] = new VehicleRecord();
        return result;
    }
}

public sealed class SlotModel
{
    public PartyMember[] Party { get; set; } = CreateParty();
    public MemberBody[] Templates { get; set; } = CreateTemplates();
    public InventoryItem[] Inventory { get; set; } = CreateInventory();
    public WorldData World { get; set; } = new();

    private static PartyMember[] CreateParty()
    {
        var result = new PartyMember[SaveLayout.PartyRecordCount];
        for (var index = 0; index < result.Length; index += 1) result[index] = new PartyMember();
        return result;
    }

    private static MemberBody[] CreateTemplates()
    {
        var result = new MemberBody[SaveLayout.TemplateCount];
        for (var index = 0; index < result.Length; index += 1) result[index] = new MemberBody();
        return result;
    }

    private static InventoryItem[] CreateInventory()
    {
        var result = new InventoryItem[SaveLayout.InventorySlots];
        for (var index = 0; index < result.Length; index += 1) result[index] = new InventoryItem();
        return result;
    }
}

public sealed class SaveSlot
{
    public int Index { get; init; }
    public bool MarkerOk { get; init; }
    public bool Active => MarkerOk;
    public ChecksumInfo Checksum { get; init; } = new(0, 0, false);
    public SlotModel? Model { get; init; }
    public byte[] RawBytes { get; init; } = [];
    public string RawHex => Convert.ToHexString(RawBytes);
}

public sealed class ParsedSaveFile
{
    public int Size { get; init; }
    public SaveSlot[] Slots { get; init; } = [];
}
