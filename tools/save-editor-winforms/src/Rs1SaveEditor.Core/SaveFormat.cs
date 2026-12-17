namespace Rs1SaveEditor.Core;

public static class SaveFormat
{
    private static SaveEditorException Fail(string message) => new(SaveErrorCode.Validation, message);

    public static ushort ChecksumSlot(ReadOnlySpan<byte> slot)
    {
        if (slot.Length != SaveLayout.SlotSize)
        {
            throw Fail($"Slot must be exactly {SaveLayout.SlotSize} bytes (0x{SaveLayout.SlotSize:X}).");
        }
        var sum = 0;
        for (var offset = 0; offset < SaveLayout.ChecksumEnd; offset += 2)
        {
            sum = (sum + (slot[offset] | (slot[offset + 1] << 8))) & 0xFFFF;
        }
        return (ushort)sum;
    }

    public static bool SlotMarkerOk(ReadOnlySpan<byte> slot)
    {
        return slot.Length >= SaveLayout.SlotSize
            && slot[SaveLayout.MarkerOffset] == 0xCD
            && slot[SaveLayout.MarkerOffset + 1] == 0xCD;
    }

    public static ChecksumInfo ChecksumInfo(ReadOnlySpan<byte> slot)
    {
        var stored = ReadU16(slot, SaveLayout.ChecksumOffset);
        var computed = ChecksumSlot(slot);
        return new ChecksumInfo(stored, computed, stored == computed);
    }

    private static MemberBody ParseMemberFields(ReadOnlySpan<byte> slot, int baseOffset)
    {
        var hp = ReadU16(slot, baseOffset + 0x0C);
        var maxHp = ReadU16(slot, baseOffset + 0x0E);
        var stats = slot.Slice(baseOffset + 0x14, SaveLayout.StatsCount).ToArray();
        var armor = new byte[SaveLayout.ArmorCount];
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            armor[index] = slot[baseOffset + SaveLayout.ArmorOffsets[index]];
        }
        var weapons = new WeaponSlot[SaveLayout.WeaponCount];
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            var weaponBase = baseOffset + SaveLayout.WeaponOffset + index * 2;
            weapons[index] = new WeaponSlot
            {
                Id = slot[weaponBase],
                Uses = slot[weaponBase + 1]
            };
        }
        var magic = new MagicColumn[SaveLayout.MagicColumnCount];
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            var first = slot[baseOffset + SaveLayout.MagicOffset + column];
            magic[column] = new MagicColumn
            {
                Stored = (byte)((first & 0x80) != 0 ? 1 : 0),
                Current = (byte)(first & 0x7F),
                Max = slot[baseOffset + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride + column],
                Mask = slot[baseOffset + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride * 2 + column]
            };
        }
        var armorAux = new byte[SaveLayout.ArmorCount];
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            armorAux[index] = slot[baseOffset + SaveLayout.PackedArmorAuxOffset + index * 2];
        }
        return new MemberBody
        {
            CharacterId = slot[baseOffset + SaveLayout.CharacterIdOffset],
            SexHand = slot[baseOffset + SaveLayout.PackedSexHandOffset],
            StatusWord = ReadU16(slot, baseOffset + SaveLayout.PackedStatusOffset),
            Hp = hp,
            MaxHp = maxHp,
            Wp = slot[baseOffset + 0x4B],
            MaxWp = slot[baseOffset + 0x4A],
            ReservedWord = ReadU16(slot, baseOffset + SaveLayout.PackedReservedOffset),
            StateGate = ReadU16(slot, baseOffset + SaveLayout.PackedStateGateOffset),
            Stats = stats,
            Armor = armor,
            ArmorLead = slot[baseOffset + SaveLayout.PackedArmorLeadOffset],
            ArmorAux = armorAux,
            Weapons = weapons,
            Magic = magic
        };
    }

    private static PartyMember ParsePartyMember(ReadOnlySpan<byte> slot, int recordIndex)
    {
        var baseOffset = recordIndex * SaveLayout.RecordSize;
        var name = slot.Slice(baseOffset, SaveLayout.NameLength).ToArray();
        var fields = ParseMemberFields(slot, baseOffset);
        return new PartyMember
        {
            Name = name,
            CharacterId = fields.CharacterId,
            SexHand = fields.SexHand,
            StatusWord = fields.StatusWord,
            Hp = fields.Hp,
            MaxHp = fields.MaxHp,
            Wp = fields.Wp,
            MaxWp = fields.MaxWp,
            ReservedWord = fields.ReservedWord,
            StateGate = fields.StateGate,
            Stats = fields.Stats,
            Armor = fields.Armor,
            ArmorLead = fields.ArmorLead,
            ArmorAux = fields.ArmorAux,
            Weapons = fields.Weapons,
            Magic = fields.Magic
        };
    }

    private static MemberBody ParseTemplate(ReadOnlySpan<byte> slot, int templateIndex)
    {
        var bodyStart = SaveLayout.TemplateOffset + templateIndex * SaveLayout.TemplateBodySize;
        return ParseMemberFields(slot, bodyStart - SaveLayout.CharacterIdOffset);
    }

    private static InventoryItem[] ParseInventory(ReadOnlySpan<byte> slot)
    {
        var inventory = new InventoryItem[SaveLayout.InventorySlots];
        for (var index = 0; index < SaveLayout.InventorySlots; index += 1)
        {
            var offset = SaveLayout.InventoryOffset + index * 2;
            inventory[index] = new InventoryItem
            {
                Id = slot[offset],
                Qty = slot[offset + 1]
            };
        }
        return inventory;
    }

    private static WorldData ParseWorld(ReadOnlySpan<byte> slot)
    {
        var vehicleRecords = new VehicleRecord[SaveLayout.VehicleRecordCount];
        for (var index = 0; index < SaveLayout.VehicleRecordCount; index += 1)
        {
            var baseOffset = SaveLayout.VehicleRecordsOffset + index * 4;
            vehicleRecords[index] = new VehicleRecord
            {
                MapWord = ReadU16(slot, baseOffset),
                CoordX = slot[baseOffset + 2],
                CoordY = slot[baseOffset + 3]
            };
        }
        return new WorldData
        {
            Formation = slot.Slice(SaveLayout.FormationOffset, SaveLayout.FormationCount).ToArray(),
            PartyCount = slot[SaveLayout.PartyCountOffset],
            Gold = ReadU16(slot, 0x806),
            Jewels = slot[0x808],
            MapWord = ReadU16(slot, 0x809),
            CoordX = slot[0x80B],
            CoordY = slot[0x80C],
            VehicleRecords = vehicleRecords,
            VehicleCompanion = slot[SaveLayout.VehicleCompanionOffset],
            CurrentVehicle = slot[SaveLayout.CurrentVehicleOffset],
            RegionUnlocked = ReadU16(slot, 0x89D),
            AreaConditions = slot.Slice(SaveLayout.AreaConditionOffset, SaveLayout.AreaConditionCount).ToArray(),
            PreviousMapWord = ReadU16(slot, SaveLayout.PreviousMapOffset),
            PreviousCoordX = slot[SaveLayout.PreviousCoordXOffset],
            PreviousCoordY = slot[SaveLayout.PreviousCoordYOffset],
            MessageSpeed = (byte)(slot[SaveLayout.MessageSpeedOffset] & 0x0F),
            AreaNameId = slot[SaveLayout.AreaNameOffset],
            EventRank = ReadU16(slot, 0x925),
            Facing = (byte)((slot[0x9A0] >> 4) & 0x03),
            Speed = (byte)(slot[0x9A0] & 0x0F)
        };
    }

    public static SlotModel ParseSlotModel(ReadOnlySpan<byte> slot)
    {
        if (slot.Length != SaveLayout.SlotSize)
        {
            throw Fail($"Slot must be exactly {SaveLayout.SlotSize} bytes.");
        }
        var party = new PartyMember[SaveLayout.PartyRecordCount];
        for (var index = 0; index < SaveLayout.PartyRecordCount; index += 1)
        {
            party[index] = ParsePartyMember(slot, index);
        }
        var templates = new MemberBody[SaveLayout.TemplateCount];
        for (var index = 0; index < SaveLayout.TemplateCount; index += 1)
        {
            templates[index] = ParseTemplate(slot, index);
        }
        var inventory = ParseInventory(slot);
        var world = ParseWorld(slot);
        return new SlotModel
        {
            Party = party,
            Templates = templates,
            Inventory = inventory,
            World = world
        };
    }

    public static SaveSlot ParseSlot(ReadOnlySpan<byte> slot, int index = 1)
    {
        if (slot.Length != SaveLayout.SlotSize)
        {
            throw Fail($"Slot {index} must be exactly {SaveLayout.SlotSize} bytes.");
        }
        var markerOk = SlotMarkerOk(slot);
        var checksum = ChecksumInfo(slot);
        return new SaveSlot
        {
            Index = index,
            MarkerOk = markerOk,
            Checksum = checksum,
            Model = markerOk ? ParseSlotModel(slot) : null,
            RawBytes = slot.ToArray()
        };
    }

    public static ParsedSaveFile ParseSaveFile(byte[]? bytes)
    {
        if (bytes is null)
        {
            throw Fail("Save data must be a byte array.");
        }
        if (bytes.Length < SaveLayout.MinFileSize)
        {
            throw Fail($"Save file must be at least {SaveLayout.MinFileSize} bytes (0x{SaveLayout.MinFileSize:X4}); got {bytes.Length}.");
        }
        var slots = new SaveSlot[SaveLayout.SlotCount];
        for (var index = 0; index < SaveLayout.SlotCount; index += 1)
        {
            var start = index * SaveLayout.SlotSize;
            slots[index] = ParseSlot(bytes.AsSpan(start, SaveLayout.SlotSize), index + 1);
        }
        return new ParsedSaveFile
        {
            Size = bytes.Length,
            Slots = slots
        };
    }

    private static void RequireObject(object? value, string label)
    {
        if (value is null)
        {
            throw Fail($"{label} must be an object.");
        }
    }

    private static void RequireArray<T>(T[]? value, int length, string label)
    {
        if (value is null || value.Length != length)
        {
            throw Fail($"{label} must be an array of length {length}.");
        }
    }

    private static int RequireInt(int value, int min, int max, string label)
    {
        if (value < min || value > max)
        {
            throw Fail($"{label} must be an integer between {min} and {max}.");
        }
        return value;
    }

    private static int RequireFieldMapWord(int value, string label, bool allowUnset = true)
    {
        var valid = (allowUnset && value == 0)
            || (value >= SaveLayout.FieldMapWordMin && value <= SaveLayout.FieldMapWordMax);
        if (!valid)
        {
            throw Fail($"{label} must be {(allowUnset ? "0 (unset) or " : "")}a 16-bit field-map word between 0x0500 and 0x08FF.");
        }
        return value;
    }

    private static void ValidateMemberFields(MemberBody member, string label)
    {
        RequireInt(member.CharacterId, 0, SaveLayout.CharacterTableCount - 1, $"{label} character ID");
        RequireInt(member.SexHand, 0, 255, $"{label} sex/hand byte");
        RequireInt(member.StatusWord, 0, 0xFFFF, $"{label} status word");
        RequireInt(member.Hp, 0, 0xFFFF, $"{label} HP");
        RequireInt(member.MaxHp, 0, 0xFFFF, $"{label} max HP");
        RequireInt(member.ReservedWord, 0, 0xFFFF, $"{label} reserved word");
        RequireInt(member.StateGate, 0, 0xFFFF, $"{label} state gate word");
        RequireInt(member.Wp, 0, 255, $"{label} WP");
        RequireInt(member.MaxWp, 0, 255, $"{label} max WP");
        RequireInt(member.ArmorLead, 0, 255, $"{label} armor lead byte");
        RequireArray(member.ArmorAux, SaveLayout.ArmorCount, $"{label} armor auxiliary bytes");
        RequireArray(member.Stats, SaveLayout.StatsCount, $"{label} stats");
        RequireArray(member.Armor, SaveLayout.ArmorCount, $"{label} armor");
        RequireArray(member.Weapons, SaveLayout.WeaponCount, $"{label} weapons");
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            var weapon = member.Weapons[index];
            RequireObject(weapon, $"{label} weapon {index + 1}");
            RequireInt(weapon.Id, 0, 255, $"{label} weapon {index + 1} ID");
            RequireInt(weapon.Uses, 0, 255, $"{label} weapon {index + 1} uses");
        }
        RequireArray(member.Magic, SaveLayout.MagicColumnCount, $"{label} magic");
        for (var index = 0; index < SaveLayout.MagicColumnCount; index += 1)
        {
            var column = member.Magic[index];
            RequireObject(column, $"{label} magic column {index + 1}");
            RequireInt(column.Stored, 0, 1, $"{label} magic column {index + 1} element selector");
            RequireInt(column.Current, 0, 127, $"{label} magic column {index + 1} current level");
            RequireInt(column.Max, 0, 255, $"{label} magic column {index + 1} max level");
            RequireInt(column.Mask, 0, 255, $"{label} magic column {index + 1} spell mask");
        }
    }

    private static void ValidatePartyMember(PartyMember? member, int recordIndex)
    {
        var label = $"Party member {recordIndex + 1}";
        RequireObject(member, label);
        RequireArray(member!.Name, SaveLayout.NameLength, $"{label} name");
        ValidateMemberFields(member, label);
    }

    private static void ValidateTemplate(MemberBody? template, int templateIndex)
    {
        var label = $"Template {templateIndex + 1}";
        RequireObject(template, label);
        ValidateMemberFields(template!, label);
    }

    public static void ValidateModel(SlotModel? model)
    {
        RequireObject(model, "Slot model");
        RequireArray(model!.Party, SaveLayout.PartyRecordCount, "Party");
        for (var index = 0; index < SaveLayout.PartyRecordCount; index += 1)
        {
            ValidatePartyMember(model.Party[index], index);
        }
        RequireArray(model.Templates, SaveLayout.TemplateCount, "Templates");
        for (var index = 0; index < SaveLayout.TemplateCount; index += 1)
        {
            ValidateTemplate(model.Templates[index], index);
        }
        RequireArray(model.Inventory, SaveLayout.InventorySlots, "Inventory");
        for (var index = 0; index < SaveLayout.InventorySlots; index += 1)
        {
            var item = model.Inventory[index];
            RequireObject(item, $"Inventory slot {index + 1}");
            RequireInt(item!.Id, 0, 255, $"Inventory slot {index + 1} item ID");
            RequireInt(item.Qty, 0, 255, $"Inventory slot {index + 1} quantity");
        }
        var world = model.World;
        if (world is null)
        {
            throw Fail("World block must be an object.");
        }
        RequireArray(world.Formation, SaveLayout.FormationCount, "Formation");
        for (var index = 0; index < SaveLayout.FormationCount; index += 1)
        {
            RequireInt(world.Formation[index], 0, 15, $"Formation member {index + 1} cell");
        }
        RequireInt(world.PartyCount, 0, SaveLayout.PartyRecordCount, "Active party member count");
        RequireInt(world.Gold, 0, 0xFFFF, "Gold");
        RequireInt(world.Jewels, 0, 255, "Jewels");
        RequireFieldMapWord(world.MapWord, "Field-map word", allowUnset: false);
        RequireInt(world.CoordX, 0, 255, "Coordinate X");
        RequireInt(world.CoordY, 0, 255, "Coordinate Y");
        RequireArray(world.VehicleRecords, SaveLayout.VehicleRecordCount, "Vehicle records");
        for (var index = 0; index < SaveLayout.VehicleRecordCount; index += 1)
        {
            var record = world.VehicleRecords[index];
            RequireObject(record, $"Vehicle record {index + 1}");
            RequireFieldMapWord(record!.MapWord, $"Vehicle record {index + 1} field-map word");
            RequireInt(record.CoordX, 0, 255, $"Vehicle record {index + 1} coordinate X");
            RequireInt(record.CoordY, 0, 255, $"Vehicle record {index + 1} coordinate Y");
        }
        RequireInt(world.VehicleCompanion, 0, 255, "Vehicle companion byte");
        RequireInt(world.CurrentVehicle, 0, 4, "Current vehicle");
        RequireInt(world.RegionUnlocked, 0, 0xFFFF, "Unlocked-region word");
        RequireArray(world.AreaConditions, SaveLayout.AreaConditionCount, "Area conditions");
        for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
        {
            RequireInt(world.AreaConditions[index], 0, 255, $"Area condition byte {index + 1}");
        }
        RequireFieldMapWord(world.PreviousMapWord, "Previous field-map word");
        RequireInt(world.PreviousCoordX, 0, 255, "Previous coordinate X");
        RequireInt(world.PreviousCoordY, 0, 255, "Previous coordinate Y");
        RequireInt(world.MessageSpeed, 0, 15, "Message speed");
        RequireInt(world.AreaNameId, 0, 255, "Save-screen area label id");
        RequireInt(world.EventRank, 0, 0xFFFF, "Event rank");
        RequireInt(world.Facing, 0, 3, "Facing");
        RequireInt(world.Speed, 0, 15, "Speed");
    }

    public static byte[] EncodeSlot(ReadOnlySpan<byte> originalSlot, SlotModel? model)
    {
        if (originalSlot.Length != SaveLayout.SlotSize)
        {
            throw Fail($"Slot must be exactly {SaveLayout.SlotSize} bytes.");
        }
        if (!SlotMarkerOk(originalSlot))
        {
            throw Fail("Cannot edit an empty or invalid slot (missing CD CD marker).");
        }
        ValidateModel(model);
        var slot = originalSlot.ToArray();

        for (var recordIndex = 0; recordIndex < SaveLayout.PartyRecordCount; recordIndex += 1)
        {
            var baseOffset = recordIndex * SaveLayout.RecordSize;
            var member = model!.Party[recordIndex];
            for (var nameIndex = 0; nameIndex < SaveLayout.NameLength; nameIndex += 1)
            {
                slot[baseOffset + nameIndex] = member.Name[nameIndex];
            }
            WriteMemberFields(slot, baseOffset, member);
        }

        for (var templateIndex = 0; templateIndex < SaveLayout.TemplateCount; templateIndex += 1)
        {
            var bodyStart = SaveLayout.TemplateOffset + templateIndex * SaveLayout.TemplateBodySize;
            WriteMemberFields(slot, bodyStart - SaveLayout.CharacterIdOffset, model!.Templates[templateIndex]);
        }

        for (var index = 0; index < SaveLayout.InventorySlots; index += 1)
        {
            var offset = SaveLayout.InventoryOffset + index * 2;
            slot[offset] = model!.Inventory[index].Id;
            slot[offset + 1] = model.Inventory[index].Qty;
        }

        var world = model!.World;
        for (var index = 0; index < SaveLayout.FormationCount; index += 1)
        {
            slot[SaveLayout.FormationOffset + index] = world.Formation[index];
        }
        slot[SaveLayout.PartyCountOffset] = world.PartyCount;
        WriteU16(slot, 0x806, world.Gold);
        slot[0x808] = world.Jewels;
        WriteU16(slot, 0x809, world.MapWord);
        slot[0x80B] = world.CoordX;
        slot[0x80C] = world.CoordY;
        for (var index = 0; index < SaveLayout.VehicleRecordCount; index += 1)
        {
            var record = world.VehicleRecords[index];
            var baseOffset = SaveLayout.VehicleRecordsOffset + index * 4;
            WriteU16(slot, baseOffset, record.MapWord);
            slot[baseOffset + 2] = record.CoordX;
            slot[baseOffset + 3] = record.CoordY;
        }
        slot[SaveLayout.VehicleCompanionOffset] = world.VehicleCompanion;
        slot[SaveLayout.CurrentVehicleOffset] = world.CurrentVehicle;
        WriteU16(slot, 0x89D, world.RegionUnlocked);
        for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
        {
            slot[SaveLayout.AreaConditionOffset + index] = world.AreaConditions[index];
        }
        WriteU16(slot, SaveLayout.PreviousMapOffset, world.PreviousMapWord);
        slot[SaveLayout.PreviousCoordXOffset] = world.PreviousCoordX;
        slot[SaveLayout.PreviousCoordYOffset] = world.PreviousCoordY;
        slot[SaveLayout.MessageSpeedOffset] = (byte)((slot[SaveLayout.MessageSpeedOffset] & 0xF0) | (world.MessageSpeed & 0x0F));
        slot[SaveLayout.AreaNameOffset] = world.AreaNameId;
        WriteU16(slot, 0x925, world.EventRank);
        slot[0x9A0] = (byte)((slot[0x9A0] & 0xC0) | ((world.Facing & 0x03) << 4) | (world.Speed & 0x0F));

        WriteU16(slot, SaveLayout.ChecksumOffset, ChecksumSlot(slot));
        slot[SaveLayout.MarkerOffset] = 0xCD;
        slot[SaveLayout.MarkerOffset + 1] = 0xCD;
        return slot;
    }

    private static void WriteMemberFields(byte[] slot, int baseOffset, MemberBody member)
    {
        slot[baseOffset + SaveLayout.CharacterIdOffset] = member.CharacterId;
        slot[baseOffset + SaveLayout.PackedSexHandOffset] = member.SexHand;
        WriteU16(slot, baseOffset + SaveLayout.PackedStatusOffset, member.StatusWord);
        WriteU16(slot, baseOffset + 0x0C, member.Hp);
        WriteU16(slot, baseOffset + 0x0E, member.MaxHp);
        WriteU16(slot, baseOffset + SaveLayout.PackedReservedOffset, member.ReservedWord);
        WriteU16(slot, baseOffset + SaveLayout.PackedStateGateOffset, member.StateGate);
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            slot[baseOffset + 0x14 + index] = member.Stats[index];
        }
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            slot[baseOffset + SaveLayout.ArmorOffsets[index]] = member.Armor[index];
        }
        slot[baseOffset + SaveLayout.PackedArmorLeadOffset] = member.ArmorLead;
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            slot[baseOffset + SaveLayout.PackedArmorAuxOffset + index * 2] = member.ArmorAux[index];
        }
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            var weaponBase = baseOffset + SaveLayout.WeaponOffset + index * 2;
            slot[weaponBase] = member.Weapons[index].Id;
            slot[weaponBase + 1] = member.Weapons[index].Uses;
        }
        for (var index = 0; index < SaveLayout.MagicColumnCount; index += 1)
        {
            var column = member.Magic[index];
            var current = (byte)(column.Current & 0x7F);
            slot[baseOffset + SaveLayout.MagicOffset + index] = (byte)(column.Stored != 0 ? (0x80 | current) : current);
            slot[baseOffset + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride + index] = column.Max;
            slot[baseOffset + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride * 2 + index] = column.Mask;
        }
        slot[baseOffset + 0x4A] = member.MaxWp;
        slot[baseOffset + 0x4B] = member.Wp;
    }

    /// <summary>
    /// Copies every modeled 0x44-byte template body field into a party record, mirroring
    /// copyTemplateToPartyMember in tools/save-editor/save-format.mjs. The target's 8-byte
    /// name codes, the formation array, and the active party count are left unchanged.
    /// </summary>
    public static SlotModel CopyTemplateBodyToPartyMember(SlotModel? model, int templateIndex, int targetIndex)
    {
        RequireObject(model, "Slot model");
        RequireArray(model!.Party, SaveLayout.PartyRecordCount, "Party");
        RequireArray(model.Templates, SaveLayout.TemplateCount, "Templates");
        RequireInt(templateIndex, 0, SaveLayout.TemplateCount - 1, "Source template");
        RequireInt(targetIndex, 0, SaveLayout.PartyRecordCount - 1, "Target party member");
        var source = model.Templates[templateIndex];
        RequireObject(source, $"Template {templateIndex + 1}");
        ValidateMemberFields(source!, $"Template {templateIndex + 1}");
        var target = model.Party[targetIndex];
        RequireObject(target, $"Party member {targetIndex + 1}");
        CopyMemberBody(source!, target!);
        return model;
    }

    private static void CopyMemberBody(MemberBody source, MemberBody target)
    {
        target.CharacterId = source.CharacterId;
        target.SexHand = source.SexHand;
        target.StatusWord = source.StatusWord;
        target.Hp = source.Hp;
        target.MaxHp = source.MaxHp;
        target.Wp = source.Wp;
        target.MaxWp = source.MaxWp;
        target.ReservedWord = source.ReservedWord;
        target.StateGate = source.StateGate;
        target.Stats = source.Stats.ToArray();
        target.Armor = source.Armor.ToArray();
        target.ArmorLead = source.ArmorLead;
        target.ArmorAux = source.ArmorAux.ToArray();
        var weapons = new WeaponSlot[SaveLayout.WeaponCount];
        for (var index = 0; index < weapons.Length; index += 1)
        {
            weapons[index] = new WeaponSlot
            {
                Id = source.Weapons[index].Id,
                Uses = source.Weapons[index].Uses
            };
        }
        target.Weapons = weapons;
        var magic = new MagicColumn[SaveLayout.MagicColumnCount];
        for (var index = 0; index < magic.Length; index += 1)
        {
            magic[index] = new MagicColumn
            {
                Stored = source.Magic[index].Stored,
                Current = source.Magic[index].Current,
                Max = source.Magic[index].Max,
                Mask = source.Magic[index].Mask
            };
        }
        target.Magic = magic;
    }

    public static byte[] ReplaceSlot(byte[]? bytes, int slotNumber, SlotModel? model)
    {
        if (bytes is null || bytes.Length < SaveLayout.MinFileSize)
        {
            throw Fail($"Save file must be at least {SaveLayout.MinFileSize} bytes (0x{SaveLayout.MinFileSize:X4}).");
        }
        if (slotNumber < 1 || slotNumber > SaveLayout.SlotCount)
        {
            throw Fail($"Slot number must be between 1 and {SaveLayout.SlotCount}.");
        }
        var output = (byte[])bytes.Clone();
        var start = (slotNumber - 1) * SaveLayout.SlotSize;
        var encoded = EncodeSlot(output.AsSpan(start, SaveLayout.SlotSize), model);
        encoded.AsSpan().CopyTo(output.AsSpan(start, SaveLayout.SlotSize));
        return output;
    }

    private static ushort ReadU16(ReadOnlySpan<byte> slot, int offset)
    {
        return (ushort)(slot[offset] | (slot[offset + 1] << 8));
    }

    private static void WriteU16(byte[] slot, int offset, int value)
    {
        slot[offset] = (byte)(value & 0xFF);
        slot[offset + 1] = (byte)((value >> 8) & 0xFF);
    }
}
