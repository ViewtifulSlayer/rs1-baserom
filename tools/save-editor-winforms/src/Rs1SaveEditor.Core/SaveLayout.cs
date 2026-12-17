namespace Rs1SaveEditor.Core;

public static class SaveLayout
{
    public const int SlotCount = 3;
    public const int SlotSize = 0xA00;
    public const int MinFileSize = SlotCount * SlotSize; // 0x1E00
    public const int RecordSize = 0x4C;
    public const int PartyRecordCount = 6;
    public const int CharacterIdOffset = 0x08;
    public const int CharacterTableCount = 60;
    public const int PartyCountOffset = 0x99D;
    public const int TemplateOffset = PartyRecordCount * RecordSize;
    public const int TemplateBodySize = 0x44;
    public const int TemplateCount = 23;
    public const int TemplatePaddingOffset = TemplateOffset + TemplateCount * TemplateBodySize;
    public const int FieldMapWordMin = 0x0500;
    public const int FieldMapWordMax = 0x08FF;
    public const int VehicleRecordsOffset = 0x80D;
    public const int VehicleRecordCount = 4;
    public const int VehicleCompanionOffset = 0x8FB;
    public const int CurrentVehicleOffset = 0x8FC;
    public const int PreviousMapOffset = 0x91D;
    public const int PreviousCoordXOffset = 0x91F;
    public const int PreviousCoordYOffset = 0x920;
    public const int MessageSpeedOffset = 0x922;
    public const int AreaNameOffset = 0x9A3;
    public const int PackedSexHandOffset = 0x09;
    public const int PackedStatusOffset = 0x0A;
    public const int PackedReservedOffset = 0x10;
    public const int PackedStateGateOffset = 0x12;
    public const int PackedArmorLeadOffset = 0x2B;
    public const int PackedArmorAuxOffset = 0x2D;
    public const int InventoryOffset = 0x81D;
    public const int InventorySlots = 62;
    public const int GlobalOffset = 0x800;
    public const int ChecksumOffset = 0x9FC;
    public const int MarkerOffset = 0x9FE;
    public const int ChecksumEnd = 0x9FC;
    public const int WeaponOffset = 0x3A;
    public const int WeaponCount = 8;
    public const int MagicOffset = 0x1C;
    public const int MagicColumnStride = 5;
    public const int MagicColumnCount = 5;
    public const int FormationOffset = 0x800;
    public const int FormationCount = 6;
    public const int AreaConditionOffset = 0x89F;
    public const int AreaConditionCount = 10;
    public const int NameLength = 8;
    public const int StatsCount = 8;
    public const int ArmorCount = 7;

    public static readonly int[] ArmorOffsets = [0x2C, 0x2E, 0x30, 0x32, 0x34, 0x36, 0x38];
}
