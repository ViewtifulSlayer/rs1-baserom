; Human-facing per-address guide. Companion layout reference:
; [rs1-character-blocks.md](rs1-character-blocks.md) (compact record layout, field map, confidence labels, open items).
; Slot numbering: slot numbers are 1-based; data/jp/ram-map.json uses 0-based record indices.
; Slot N base = $7E:0000 + (N-1) * $80; every party record is $80 bytes.
; Slot 1 = record 0 = $7E:0000-$7E:007F
; Slot 2 = record 1 = $7E:0080-$7E:00FF
; Slot 3 = record 2 = $7E:0100-$7E:017F
; Slot 4 = record 3 = $7E:0180-$7E:01FF
; Slot 5 = record 4 = $7E:0200-$7E:027F
; Slot 6 = record 5 = $7E:0280-$7E:02FF

## CHARACTER SLOT 1

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0000  | Name Glyph 1         |       |
| 7E0001  | Name Glyph 2         |       |
| 7E0002  | Name Glyph 3         |       |
| 7E0003  | Name Glyph 4         |       |
| 7E0004  | Name Glyph 5         |       |
| 7E0005  | Name Glyph 6         |       |
| 7E0006  | Name Glyph 7         |       |
| 7E0007  | Name Glyph 8         |       |
| 7E0008  |                      |       |
| 7E0009  |                      |       |
| 7E000A  | Character Selection  |       |
| 7E000B  | Sex/Dominant Hand    | (00: Male, Right / 40: Male, Left / 80: Female, Right / C0: Female, Left)      
| 7E000C  | Status Ailment       |       |
| 7E000D  | Status Ailment       |       |
| 7E000E  | Current HP           | Little-endian |
| 7E000F  | Current HP           | Little-endian |
| 7E0010  | Max HP (2nd Bit)     |       |
| 7E0011  | Max HP (1st Bit)     |       |
| 7E0012  | Parents' Classes     | (1F+8M, 1F+8F, 2F+8M, 2F+8F, etc. / Bleeds into Male, Female, Right-handed, Left-handed, etc until FF)      |       |
| 7E0013  | ???? (highlighted in status screen)      |       |
| 7E0014  |       |       |
| 7E0015  |       |       |


### Base Stats
| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0016  | Strength (Base)      |       |
| 7E0017  | Vitality (Base)      |       |
| 7E0018  | Dexterity (Base)     |       |
| 7E0019  | Agility (Base)       |       |
| 7E001A  | Intelligence (Base)  |       |
| 7E001B  | Willpower (Base)     |       |
| 7E001C  | Compassion (Base)    |       |
| 7E001D  | Charisma (Base)      |       |


### Modified Stats

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E001E  | Strength (Modified)  |       |
| 7E001F  | Vitality (Modified)  |       |
| 7E0020  | Dexterity (Modified) |       |
| 7E0021  | Agility (Modified)   |       |
| 7E0022  | Intelligence (Modified)      |       |
| 7E0023  | Willpower (Modified)      |       |
| 7E0024  | Compassion (Modified)      |       |
| 7E0025  | Charisma (Modified)      |       |


### Current MP

| Address | Function                    | Notes |
|---------|-----------------------------|-------|
| 7E0026  | Fire magic level (current)    |       |
| 7E0027  | Water magic level (current)   |       |
| 7E0028  | Earth magic level (current)   |       |
| 7E0029  | Wind magic level (current)    |       |
| 7E002A  | Light magic level (current)   |       |
| 7E002B  | Dark magic level (current)    | display-confirmed by a forced page (see below) |
| 7E002C  | Evil magic level (current)    | display-confirmed by a forced page (see below) |       |
| 7E002D  | Spirit magic level (current)  |       |
| 7E002E  | Sorcery magic level (current) |       |
| 7E002F  | Mirage magic level (current)  |       |


### Magic Levels

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0030  | Fire magic level (max)      |       |
| 7E0031  | Water magic level (max)      |       |
| 7E0032  | Earth magic level (max)      |       |
| 7E0033  | Wind magic level (max)      |       |
| 7E0034  | Light magic level (max)      |       |
| 7E0035  | Dark magic level (max)      |       |
| 7E0036  | Evil magic level (max)      |       |
| 7E0037  | Spirit magic level (max)      |       |
| 7E0038  | Sorcery magic level (max)      |       |
| 7E0039  | Mirage magic level (max) | |


 ### Magic Spell Mastery

| Address | Function               | Notes |
|---------|------------------------|-------|
| 7E003A  | Fire Spells Learned    | 00-FF |
| 7E003B  | Water Spells Learned   | 00-FF |
| 7E003C  | Earth Spells Learned   | 00-FF |
| 7E003D  | Wind Spells Learned    | 00-FF |
| 7E003E  | Light Spells Learned   | 00-FF |
| 7E003F  | Dark Spells Learned    | 00-FF |
| 7E0040  | Evil Spells Learned    | 00-FF |
| 7E0041  | Spirit Spells Learned  | 00-FF |
| 7E0042  | Sorcery Spells Learned | 00-FF |
| 7E0043  | Mirage Spells Learned  | 00-FF |
| [*7E0044*]  | *Unknown*


### Armor Slots

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0045  | Head Slot (Item ID)      |       |
| 7E0046  | Head Slot (Off/On?)      |       |
| 7E0047  | Body Slot (Item ID)      |       |
| 7E0048  | Body Slot (Off/On?)      |       |
| 7E0049  | Arms Slot (Item ID)      |       |
| 7E004A  | Arms Slot (Off/On?)      |       |
| 7E004B  | Feet Slot (Item ID)      |       |
| 7E004C  | Feet Slot (Off/On/)      |       |
| 7E004D  | Neck Slot (Item ID)      |       |
| 7E004E  | Neck Slot (Off/On?)      |       |
| 7E004F  | Ring Slot (Item ID)      |       |
| 7E0050  | Ring Slot (Off/On?)      |       |
| 7E0051  | Shield Slot (Item ID)      |       |
| 7E0052  | Shield Slot (Off/On?)      |       |
| 7E0053  | Weapon / Slot 1 (Item ID)      |       |
| 7E0054  | Weapon / Slot 1 (Uses/Level)      |       |
| 7E0055  | Weapon / Slot 2 (Item ID)      |       |
| 7E0056  | Weapon / Slot 2 (Uses/Level)      |       |
| 7E0057  | Weapon / Slot 3 (Item ID)      |       |
| 7E0058  | Weapon / Slot 3 (Uses/Level)      |       |
| 7E0059  | Weapon / Slot 4 (Item ID)      |       |
| 7E005A  | Weapon / Slot 4 (Uses/Level)      |       |
| 7E005B  | Weapon / Slot 5 (Item ID)      |       |
| 7E005C  | Weapon / Slot 5 (Uses/Level)      |       |
| 7E005D  | Weapon / Slot 6 (Item ID)      |       |
| 7E005E  | Weapon / Slot 6 (Uses/Level)      |       |
| 7E005F  | Weapon / Slot 7 (Item ID)|       |
| 7E0060  | Weapon / Slot 7 (Uses/Level)      |       |
| 7E0061  | Weapon / Slot 8 (Item ID)      |       |
| 7E0062  | Weapon / Slot 8 (Uses/Level)      |       |
| 7E0063  |       |       |
| 7E0064  |       |       |
| 7E0065  |       |       |
| 7E0066  | Defense (Status Screen)      |       |
| 7E0067  | Armor Weight      |       |
| 7E0068  | *Defense-related? (Changes with gear)      |       |
| 7E0069  |       |       |
| 7E006A  |       |       |
| 7E006B  |       |       |
| 7E006C  |       |       |
| 7E006D  |       |       |
| 7E006E  |       |       |
| 7E006F  |       |       |
| 7E0070  |       |       |
| 7E0071  |       |       |
| 7E0072  |       |       |
| 7E0073  |       |       |
| 7E0074  |       |       |
| 7E0075  |       |       |
| 7E0076  |       |       |
| 7E0077  |       |       |
| 7E0078  |       |       |
| 7E0079  |       |       |
| 7E007A  |       |       |
| 7E007B  |       |       |
| 7E007C  |       |       |
| 7E007D  |       |       |
| 7E007E  |       |       |
| 7E007F  |       |       |

## CHARACTER SLOT 2
; Partial pass: $7E:0080-$7E:009F and $7E:00BA-$7E:00C3 are listed; $7E:00A0-$7E:00B9 and $7E:00C4-$7E:00FF are not yet mapped.

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0080  | Name Glyph 1         |       |
| 7E0081  | Name Glyph 2         |       |
| 7E0082  | Name Glyph 3         |       |
| 7E0083  | Name Glyph 4         |       |
| 7E0084  | Name Glyph 5         |       |
| 7E0085  | Name Glyph 6         |       |
| 7E0086  | Name Glyph 7         |       |
| 7E0087  | Name Glyph 8         |       |
| 7E0088  |                      |       |
| 7E0089  |                      |       |
| 7E008A  | Character Selection  |       |
| 7E008B  | Sex/Dominant Hand    | (00: Male, Right / 40: Male, Left / 80: Female, Right / C0: Female, Left)      
| 7E008C  | Status Ailment       |       |
| 7E008D  | Status Ailment       |       |
| 7E008E  | Current HP (2nd Bit) |       |
| 7E008F  | Current HP (1st Bit) |       |
| 7E0090  | Max HP (2nd Bit)     |       |
| 7E0091  | Max HP (1st Bit)     |       |
| 7E0092  | Parents' Classes     | (1F+8M, 1F+8F, 2F+8M, 2F+8F, etc. / Bleeds into Male, Female, Right-handed, Left-handed, etc until FF)      |       |
| 7E0093  | ???? (highlighted in status screen)      |       |
| 7E0094  |       |       |
| 7E0095  |       |       |


### Base Stats
| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0096  | Strength (Base)      |       |
| 7E0097  | Vitality (Base)      |       |
| 7E0098  | Dexterity (Base)     |       |
| 7E0099  | Agility (Base)       |       |
| 7E009A  | Intelligence (Base)  |       |
| 7E009B  | Willpower (Base)     |       |
| 7E009C  | Compassion (Base)    |       |
| 7E009D  | Charisma (Base)      |       |


### Modified Stats

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E009E  | Strength (Modified)  |       |
| 7E009F  | Vitality (Modified)  |       |
| 7E00A0  | Dexterity (Modified) |       |
| 7E00A1  | Agility (Modified)   |       |
| 7E00A2  | Intelligence (Modified)      |       |
| 7E00A3  | Willpower (Modified)      |       |
| 7E00A4  | Compassion (Modified)      |       |
| 7E00A5  | Charisma (Modified)      |       |


### Current MP

| Address | Function                    | Notes |
|---------|-----------------------------|-------|
| 7E00A6  | Fire magic level (current)    |       |
| 7E00A7  | Water magic level (current)   |       |
| 7E00A8  | Earth magic level (current)   |       |
| 7E00A9  | Wind magic level (current)    |       |
| 7E00AA  | Light magic level (current)   |       |
| 7E00AB  | Dark magic level (current)    | display-confirmed by a forced page (see below) |
| 7E00AC  | Evil magic level (current)    | display-confirmed by a forced page (see below) |       |
| 7E00AD  | Spirit magic level (current)  |       |
| 7E00AE  | Sorcery magic level (current) |       |
| 7E00AF  | Mirage magic level (current)  |       |


### Magic Levels

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E00B0  | Fire magic level (max)      |       |
| 7E00B1  | Water magic level (max)      |       |
| 7E00B2  | Earth magic level (max)      |       |
| 7E00B3  | Wind magic level (max)      |       |
| 7E00B4  | Light magic level (max)      |       |
| 7E00B5  | Dark magic level (max)      |       |
| 7E00B6  | Evil magic level (max)      |       |
| 7E00B7  | Spirit magic level (max)      |       |
| 7E00B8  | Sorcery magic level (max)      |       |
| 7E00B9  | Mirage magic level (max) | |


 ### Magic Spell Mastery

| Address | Function               | Notes |
|---------|------------------------|-------|
| 7E00BA  | Fire Spells Learned    | 00-FF |
| 7E00BB  | Water Spells Learned   | 00-FF |
| 7E00BC  | Earth Spells Learned   | 00-FF |
| 7E00BD  | Wind Spells Learned    | 00-FF |
| 7E00BE  | Light Spells Learned   | 00-FF |
| 7E00BF  | Dark Spells Learned    | 00-FF |
| 7E00C0  | Evil Spells Learned    | 00-FF |
| 7E00C1  | Spirit Spells Learned  | 00-FF |
| 7E00C2  | Sorcery Spells Learned | 00-FF |
| 7E00C3  | Mirage Spells Learned  | 00-FF |
| [*7E00C4*]  | *Unknown*


### Armor Slots

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E00C5  | Head Slot (Item ID)      |       |
| 7E00C6  | Head Slot (Off/On?)      |       |
| 7E00C7  | Body Slot (Item ID)      |       |
| 7E00C8  | Body Slot (Off/On?)      |       |
| 7E00C9  | Arms Slot (Item ID)      |       |
| 7E00CA  | Arms Slot (Off/On?)      |       |
| 7E00CB  | Feet Slot (Item ID)      |       |
| 7E00CC  | Feet Slot (Off/On/)      |       |
| 7E00CD  | Neck Slot (Item ID)      |       |
| 7E00CE  | Neck Slot (Off/On?)      |       |
| 7E00CF  | Ring Slot (Item ID)      |       |
| 7E00D0  | Ring Slot (Off/On?)      |       |
| 7E00D1  | Shield Slot (Item ID)      |       |
| 7E00D2  | Shield Slot (Off/On?)      |       |
| 7E00D3  | Weapon / Slot 1 (Item ID)      |       |
| 7E00D4  | Weapon / Slot 1 (Uses/Level)      |       |
| 7E00D5  | Weapon / Slot 2 (Item ID)      |       |
| 7E00D6  | Weapon / Slot 2 (Uses/Level)      |       |
| 7E00D7  | Weapon / Slot 3 (Item ID)      |       |
| 7E00D8  | Weapon / Slot 3 (Uses/Level)      |       |
| 7E00D9  | Weapon / Slot 4 (Item ID)      |       |
| 7E00DA  | Weapon / Slot 4 (Uses/Level)      |       |
| 7E00DB  | Weapon / Slot 5 (Item ID)      |       |
| 7E00DC  | Weapon / Slot 5 (Uses/Level)      |       |
| 7E00DD  | Weapon / Slot 6 (Item ID)      |       |
| 7E00DE  | Weapon / Slot 6 (Uses/Level)      |       |
| 7E00DF  | Weapon / Slot 7 (Item ID)|       |
| 7E00E0  | Weapon / Slot 7 (Uses/Level)      |       |
| 7E00E1  | Weapon / Slot 8 (Item ID)      |       |
| 7E00E2  | Weapon / Slot 8 (Uses/Level)      |       |
| 7E00E3  |       |       |
| 7E00E4  |       |       |
| 7E00E5  |       |       |
| 7E00E6  | Defense (Status Screen)      |       |
| 7E00E7  | Armor Weight      |       |
| 7E00E8  | *Defense-related? (Changes with gear)      |       |
| 7E00E9  |       |       |
| 7E00EA  |       |       |
| 7E00EB  |       |       |
| 7E00EC  |       |       |
| 7E00ED  |       |       |
| 7E00EE  |       |       |
| 7E00EF  |       |       |
| 7E00F0  |       |       |
| 7E00F1  |       |       |
| 7E00F2  |       |       |
| 7E00F3  |       |       |
| 7E00F4  |       |       |
| 7E00F5  |       |       |
| 7E00F6  |       |       |
| 7E00F7  |       |       |
| 7E00F8  |       |       |
| 7E00F9  |       |       |
| 7E00FA  |       |       |
| 7E00FB  |       |       |
| 7E00FC  |       |       |
| 7E00FD  |       |       |
| 7E00FE  |       |       |
| 7E00FF  |       |       |


## CHARACTER SLOT 3
| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0100  | Name Glyph 1         |       |
| 7E0101  | Name Glyph 2         |       |
| 7E0102  | Name Glyph 3         |       |
| 7E0103  | Name Glyph 4         |       |
| 7E0104  | Name Glyph 5         |       |
| 7E0105  | Name Glyph 6         |       |
| 7E0106  | Name Glyph 7         |       |
| 7E0107  | Name Glyph 8         |       |
| 7E0108  |                      |       |
| 7E0109  |                      |       |
| 7E010A  | Character Selection  |       |
| 7E010B  | Sex/Dominant Hand    | (00: Male, Right / 40: Male, Left / 80: Female, Right / C0: Female, Left)      
| 7E010C  | Status Ailment       |       |
| 7E010D  | Status Ailment       |       |
| 7E010E  | Current HP (2nd Bit) |       |
| 7E010F  | Current HP (1st Bit) |       |
| 7E0110  | Max HP (2nd Bit)     |       |
| 7E0111  | Max HP (1st Bit)     |       |
| 7E0112  | Parents' Classes     | (1F+8M, 1F+8F, 2F+8M, 2F+8F, etc. / Bleeds into Male, Female, Right-handed, Left-handed, etc until FF)      |       |
| 7E0113  | ???? (highlighted in status screen)      |       |
| 7E0114  |       |       |
| 7E0115  |       |       |


### Base Stats
| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0116  | Strength (Base)      |       |
| 7E0117  | Vitality (Base)      |       |
| 7E0118  | Dexterity (Base)     |       |
| 7E0119  | Agility (Base)       |       |
| 7E011A  | Intelligence (Base)  |       |
| 7E011B  | Willpower (Base)     |       |
| 7E011C  | Compassion (Base)    |       |
| 7E011D  | Charisma (Base)      |       |


### Modified Stats

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E011E  | Strength (Modified)  |       |
| 7E011F  | Vitality (Modified)  |       |
| 7E0120  | Dexterity (Modified) |       |
| 7E0121  | Agility (Modified)   |       |
| 7E0122  | Intelligence (Modified)      |       |
| 7E0123  | Willpower (Modified)      |       |
| 7E0124  | Compassion (Modified)      |       |
| 7E0125  | Charisma (Modified)      |       |


### Current MP

| Address | Function                    | Notes |
|---------|-----------------------------|-------|
| 7E0126  | Fire magic level (current)    |       |
| 7E0127  | Water magic level (current)   |       |
| 7E0128  | Earth magic level (current)   |       |
| 7E0129  | Wind magic level (current)    |       |
| 7E012A  | Light magic level (current)   |       |
| 7E012B  | Dark magic level (current)    | display-confirmed by a forced page (see below) |
| 7E012C  | Evil magic level (current)    | display-confirmed by a forced page (see below) |       |
| 7E012D  | Spirit magic level (current)  |       |
| 7E012E  | Sorcery magic level (current) |       |
| 7E012F  | Mirage magic level (current)  |       |


### Magic Levels

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0130  | Fire magic level (max)      |       |
| 7E0131  | Water magic level (max)      |       |
| 7E0132  | Earth magic level (max)      |       |
| 7E0133  | Wind magic level (max)      |       |
| 7E0134  | Light magic level (max)      |       |
| 7E0135  | Dark magic level (max)      |       |
| 7E0136  | Evil magic level (max)      |       |
| 7E0137  | Spirit magic level (max)      |       |
| 7E0138  | Sorcery magic level (max)      |       |
| 7E0139  | Mirage magic level (max) | |


 ### Magic Spell Mastery

| Address | Function               | Notes |
|---------|------------------------|-------|
| 7E013A  | Fire Spells Learned    | 00-FF |
| 7E013B  | Water Spells Learned   | 00-FF |
| 7E013C  | Earth Spells Learned   | 00-FF |
| 7E013D  | Wind Spells Learned    | 00-FF |
| 7E013E  | Light Spells Learned   | 00-FF |
| 7E013F  | Dark Spells Learned    | 00-FF |
| 7E0140  | Evil Spells Learned    | 00-FF |
| 7E0141  | Spirit Spells Learned  | 00-FF |
| 7E0142  | Sorcery Spells Learned | 00-FF |
| 7E0143  | Mirage Spells Learned  | 00-FF |
| [*7E0144*]  | *Unknown*


### Armor Slots

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0145  | Head Slot (Item ID)      |       |
| 7E0146  | Head Slot (Off/On?)      |       |
| 7E0147  | Body Slot (Item ID)      |       |
| 7E0148  | Body Slot (Off/On?)      |       |
| 7E0149  | Arms Slot (Item ID)      |       |
| 7E014A  | Arms Slot (Off/On?)      |       |
| 7E014B  | Feet Slot (Item ID)      |       |
| 7E014C  | Feet Slot (Off/On/)      |       |
| 7E014D  | Neck Slot (Item ID)      |       |
| 7E014E  | Neck Slot (Off/On?)      |       |
| 7E014F  | Ring Slot (Item ID)      |       |
| 7E0150  | Ring Slot (Off/On?)      |       |
| 7E0151  | Shield Slot (Item ID)      |       |
| 7E0152  | Shield Slot (Off/On?)      |       |
| 7E0153  | Weapon / Slot 1 (Item ID)      |       |
| 7E0154  | Weapon / Slot 1 (Uses/Level)      |       |
| 7E0155  | Weapon / Slot 2 (Item ID)      |       |
| 7E0156  | Weapon / Slot 2 (Uses/Level)      |       |
| 7E0157  | Weapon / Slot 3 (Item ID)      |       |
| 7E0158  | Weapon / Slot 3 (Uses/Level)      |       |
| 7E0159  | Weapon / Slot 4 (Item ID)      |       |
| 7E015A  | Weapon / Slot 4 (Uses/Level)      |       |
| 7E015B  | Weapon / Slot 5 (Item ID)      |       |
| 7E015C  | Weapon / Slot 5 (Uses/Level)      |       |
| 7E015D  | Weapon / Slot 6 (Item ID)      |       |
| 7E015E  | Weapon / Slot 6 (Uses/Level)      |       |
| 7E015F  | Weapon / Slot 7 (Item ID)|       |
| 7E0160  | Weapon / Slot 7 (Uses/Level)      |       |
| 7E0161  | Weapon / Slot 8 (Item ID)      |       |
| 7E0162  | Weapon / Slot 8 (Uses/Level)      |       |
| 7E0163  |       |       |
| 7E0164  |       |       |
| 7E0165  |       |       |
| 7E0166  | Defense (Status Screen)      |       |
| 7E0167  | Armor Weight      |       |
| 7E0168  | *Defense-related? (Changes with gear)      |       |
| 7E0169  |       |       |
| 7E016A  |       |       |
| 7E016B  |       |       |
| 7E016C  |       |       |
| 7E016D  |       |       |
| 7E016E  |       |       |
| 7E016F  |       |       |
| 7E0170  |       |       |
| 7E0171  |       |       |
| 7E0172  |       |       |
| 7E0173  |       |       |
| 7E0174  |       |       |
| 7E0175  |       |       |
| 7E0176  |       |       |
| 7E0177  |       |       |
| 7E0178  |       |       |
| 7E0179  |       |       |
| 7E017A  |       |       |
| 7E017B  |       |       |
| 7E017C  |       |       |
| 7E017D  |       |       |
| 7E017E  |       |       |
| 7E017F  |       |       |

## CHARACTER SLOT 4

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0180  | Name Glyph 1         |       |
| 7E0181  | Name Glyph 2         |       |
| 7E0182  | Name Glyph 3         |       |
| 7E0183  | Name Glyph 4         |       |
| 7E0184  | Name Glyph 5         |       |
| 7E0185  | Name Glyph 6         |       |
| 7E0186  | Name Glyph 7         |       |
| 7E0187  | Name Glyph 8         |       |
| 7E0188  |                      |       |
| 7E0189  |                      |       |
| 7E018A  | Character Selection  |       |
| 7E018B  | Sex/Dominant Hand    | (00: Male, Right / 40: Male, Left / 80: Female, Right / C0: Female, Left)      
| 7E018C  | Status Ailment       |       |
| 7E018D  | Status Ailment       |       |
| 7E018E  | Current HP (2nd Bit) |       |
| 7E018F  | Current HP (1st Bit) |       |
| 7E0190  | Max HP (2nd Bit)     |       |
| 7E0191  | Max HP (1st Bit)     |       |
| 7E0192  | Parents' Classes     | (1F+8M, 1F+8F, 2F+8M, 2F+8F, etc. / Bleeds into Male, Female, Right-handed, Left-handed, etc until FF)      |       |
| 7E0193  | ???? (highlighted in status screen)      |       |
| 7E0194  |       |       |
| 7E0195  |       |       |


### Base Stats
| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0196  | Strength (Base)      |       |
| 7E0197  | Vitality (Base)      |       |
| 7E0198  | Dexterity (Base)     |       |
| 7E0199  | Agility (Base)       |       |
| 7E019A  | Intelligence (Base)  |       |
| 7E019B  | Willpower (Base)     |       |
| 7E019C  | Compassion (Base)    |       |
| 7E019D  | Charisma (Base)      |       |


### Modified Stats

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E019E  | Strength (Modified)  |       |
| 7E019F  | Vitality (Modified)  |       |
| 7E01A0  | Dexterity (Modified) |       |
| 7E01A1  | Agility (Modified)   |       |
| 7E01A2  | Intelligence (Modified)      |       |
| 7E01A3  | Willpower (Modified)      |       |
| 7E01A4  | Compassion (Modified)      |       |
| 7E01A5  | Charisma (Modified)      |       |


### Current MP

| Address | Function                    | Notes |
|---------|-----------------------------|-------|
| 7E01A6  | Fire magic level (current)    |       |
| 7E01A7  | Water magic level (current)   |       |
| 7E01A8  | Earth magic level (current)   |       |
| 7E01A9  | Wind magic level (current)    |       |
| 7E01AA  | Light magic level (current)   |       |
| 7E01AB  | Dark magic level (current)    | display-confirmed by a forced page (see below) |
| 7E01AC  | Evil magic level (current)    | display-confirmed by a forced page (see below) |       |
| 7E01AD  | Spirit magic level (current)  |       |
| 7E01AE  | Sorcery magic level (current) |       |
| 7E01AF  | Mirage magic level (current)  |       |


### Magic Levels

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E01B0  | Fire magic level (max)      |       |
| 7E01B1  | Water magic level (max)      |       |
| 7E01B2  | Earth magic level (max)      |       |
| 7E01B3  | Wind magic level (max)      |       |
| 7E01B4  | Light magic level (max)      |       |
| 7E01B5  | Dark magic level (max)      |       |
| 7E01B6  | Evil magic level (max)      |       |
| 7E01B7  | Spirit magic level (max)      |       |
| 7E01B8  | Sorcery magic level (max)      |       |
| 7E01B9  | Mirage magic level (max) | |


 ### Magic Spell Mastery

| Address | Function               | Notes |
|---------|------------------------|-------|
| 7E01BA  | Fire Spells Learned    | 00-FF |
| 7E01BB  | Water Spells Learned   | 00-FF |
| 7E01BC  | Earth Spells Learned   | 00-FF |
| 7E01BD  | Wind Spells Learned    | 00-FF |
| 7E01BE  | Light Spells Learned   | 00-FF |
| 7E01BF  | Dark Spells Learned    | 00-FF |
| 7E01C0  | Evil Spells Learned    | 00-FF |
| 7E01C1  | Spirit Spells Learned  | 00-FF |
| 7E01C2  | Sorcery Spells Learned | 00-FF |
| 7E01C3  | Mirage Spells Learned  | 00-FF |
| [*7E01C4*]  | *Unknown*


### Armor Slots

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E01C5  | Head Slot (Item ID)      |       |
| 7E01C6  | Head Slot (Off/On?)      |       |
| 7E01C7  | Body Slot (Item ID)      |       |
| 7E01C8  | Body Slot (Off/On?)      |       |
| 7E01C9  | Arms Slot (Item ID)      |       |
| 7E01CA  | Arms Slot (Off/On?)      |       |
| 7E01CB  | Feet Slot (Item ID)      |       |
| 7E01CC  | Feet Slot (Off/On/)      |       |
| 7E01CD  | Neck Slot (Item ID)      |       |
| 7E01CE  | Neck Slot (Off/On?)      |       |
| 7E01CF  | Ring Slot (Item ID)      |       |
| 7E01D0  | Ring Slot (Off/On?)      |       |
| 7E01D1  | Shield Slot (Item ID)      |       |
| 7E01D2  | Shield Slot (Off/On?)      |       |
| 7E01D3  | Weapon / Slot 1 (Item ID)      |       |
| 7E01D4  | Weapon / Slot 1 (Uses/Level)      |       |
| 7E01D5  | Weapon / Slot 2 (Item ID)      |       |
| 7E01D6  | Weapon / Slot 2 (Uses/Level)      |       |
| 7E01D7  | Weapon / Slot 3 (Item ID)      |       |
| 7E01D8  | Weapon / Slot 3 (Uses/Level)      |       |
| 7E01D9  | Weapon / Slot 4 (Item ID)      |       |
| 7E01DA  | Weapon / Slot 4 (Uses/Level)      |       |
| 7E01DB  | Weapon / Slot 5 (Item ID)      |       |
| 7E01DC  | Weapon / Slot 5 (Uses/Level)      |       |
| 7E01DD  | Weapon / Slot 6 (Item ID)      |       |
| 7E01DE  | Weapon / Slot 6 (Uses/Level)      |       |
| 7E01DF  | Weapon / Slot 7 (Item ID)|       |
| 7E01E0  | Weapon / Slot 7 (Uses/Level)      |       |
| 7E01E1  | Weapon / Slot 8 (Item ID)      |       |
| 7E01E2  | Weapon / Slot 8 (Uses/Level)      |       |
| 7E01E3  |       |       |
| 7E01E4  |       |       |
| 7E01E5  |       |       |
| 7E01E6  | Defense (Status Screen)      |       |
| 7E01E7  | Armor Weight      |       |
| 7E01E8  | *Defense-related? (Changes with gear)      |       |
| 7E01E9  |       |       |
| 7E01EA  |       |       |
| 7E01EB  |       |       |
| 7E01EC  |       |       |
| 7E01ED  |       |       |
| 7E01EE  |       |       |
| 7E01EF  |       |       |
| 7E01F0  |       |       |
| 7E01F1  |       |       |
| 7E01F2  |       |       |
| 7E01F3  |       |       |
| 7E01F4  |       |       |
| 7E01F5  |       |       |
| 7E01F6  |       |       |
| 7E01F7  |       |       |
| 7E01F8  |       |       |
| 7E01F9  |       |       |
| 7E01FA  |       |       |
| 7E01FB  |       |       |
| 7E01FC  |       |       |
| 7E01FD  |       |       |
| 7E01FE  |       |       |
| 7E01FF  |       |       |


## CHARACTER SLOT 5

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0200  | Name Glyph 1         |       |
| 7E0201  | Name Glyph 2         |       |
| 7E0202  | Name Glyph 3         |       |
| 7E0203  | Name Glyph 4         |       |
| 7E0204  | Name Glyph 5         |       |
| 7E0205  | Name Glyph 6         |       |
| 7E0206  | Name Glyph 7         |       |
| 7E0207  | Name Glyph 8         |       |
| 7E0208  |                      |       |
| 7E0209  |                      |       |
| 7E020A  | Character Selection  |       |
| 7E020B  | Sex/Dominant Hand    | (00: Male, Right / 40: Male, Left / 80: Female, Right / C0: Female, Left)      
| 7E020C  | Status Ailment       |       |
| 7E020D  | Status Ailment       |       |
| 7E020E  | Current HP (2nd Bit) |       |
| 7E020F  | Current HP (1st Bit) |       |
| 7E0210  | Max HP (2nd Bit)     |       |
| 7E0211  | Max HP (1st Bit)     |       |
| 7E0212  | Parents' Classes     | (1F+8M, 1F+8F, 2F+8M, 2F+8F, etc. / Bleeds into Male, Female, Right-handed, Left-handed, etc until FF)      |       |
| 7E0213  | ???? (highlighted in status screen)      |       |
| 7E0214  |       |       |
| 7E0215  |       |       |


### Base Stats
| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0216  | Strength (Base)      |       |
| 7E0217  | Vitality (Base)      |       |
| 7E0218  | Dexterity (Base)     |       |
| 7E0219  | Agility (Base)       |       |
| 7E021A  | Intelligence (Base)  |       |
| 7E021B  | Willpower (Base)     |       |
| 7E021C  | Compassion (Base)    |       |
| 7E021D  | Charisma (Base)      |       |


### Modified Stats

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E021E  | Strength (Modified)  |       |
| 7E021F  | Vitality (Modified)  |       |
| 7E0220  | Dexterity (Modified) |       |
| 7E0221  | Agility (Modified)   |       |
| 7E0222  | Intelligence (Modified)      |       |
| 7E0223  | Willpower (Modified)      |       |
| 7E0224  | Compassion (Modified)      |       |
| 7E0225  | Charisma (Modified)      |       |


### Current MP

| Address | Function                    | Notes |
|---------|-----------------------------|-------|
| 7E0226  | Fire magic level (current)    |       |
| 7E0227  | Water magic level (current)   |       |
| 7E0228  | Earth magic level (current)   |       |
| 7E0229  | Wind magic level (current)    |       |
| 7E022A  | Light magic level (current)   |       |
| 7E022B  | Dark magic level (current)    | display-confirmed by a forced page (see below) |
| 7E022C  | Evil magic level (current)    | display-confirmed by a forced page (see below) |       |
| 7E022D  | Spirit magic level (current)  |       |
| 7E022E  | Sorcery magic level (current) |       |
| 7E022F  | Mirage magic level (current)  |       |


### Magic Levels

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0230  | Fire magic level (max)      |       |
| 7E0231  | Water magic level (max)      |       |
| 7E0232  | Earth magic level (max)      |       |
| 7E0233  | Wind magic level (max)      |       |
| 7E0234  | Light magic level (max)      |       |
| 7E0235  | Dark magic level (max)      |       |
| 7E0236  | Evil magic level (max)      |       |
| 7E0237  | Spirit magic level (max)      |       |
| 7E0238  | Sorcery magic level (max)      |       |
| 7E0239  | Mirage magic level (max) | |


 ### Magic Spell Mastery

| Address | Function               | Notes |
|---------|------------------------|-------|
| 7E023A  | Fire Spells Learned    | 00-FF |
| 7E023B  | Water Spells Learned   | 00-FF |
| 7E023C  | Earth Spells Learned   | 00-FF |
| 7E023D  | Wind Spells Learned    | 00-FF |
| 7E023E  | Light Spells Learned   | 00-FF |
| 7E023F  | Dark Spells Learned    | 00-FF |
| 7E0240  | Evil Spells Learned    | 00-FF |
| 7E0241  | Spirit Spells Learned  | 00-FF |
| 7E0242  | Sorcery Spells Learned | 00-FF |
| 7E0243  | Mirage Spells Learned  | 00-FF |
| [*7E0244*]  | *Unknown*


### Armor Slots

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0245  | Head Slot (Item ID)      |       |
| 7E0246  | Head Slot (Off/On?)      |       |
| 7E0247  | Body Slot (Item ID)      |       |
| 7E0248  | Body Slot (Off/On?)      |       |
| 7E0249  | Arms Slot (Item ID)      |       |
| 7E024A  | Arms Slot (Off/On?)      |       |
| 7E024B  | Feet Slot (Item ID)      |       |
| 7E024C  | Feet Slot (Off/On/)      |       |
| 7E024D  | Neck Slot (Item ID)      |       |
| 7E024E  | Neck Slot (Off/On?)      |       |
| 7E024F  | Ring Slot (Item ID)      |       |
| 7E0250  | Ring Slot (Off/On?)      |       |
| 7E0251  | Shield Slot (Item ID)      |       |
| 7E0252  | Shield Slot (Off/On?)      |       |
| 7E0253  | Weapon / Slot 1 (Item ID)      |       |
| 7E0254  | Weapon / Slot 1 (Uses/Level)      |       |
| 7E0255  | Weapon / Slot 2 (Item ID)      |       |
| 7E0256  | Weapon / Slot 2 (Uses/Level)      |       |
| 7E0257  | Weapon / Slot 3 (Item ID)      |       |
| 7E0258  | Weapon / Slot 3 (Uses/Level)      |       |
| 7E0259  | Weapon / Slot 4 (Item ID)      |       |
| 7E025A  | Weapon / Slot 4 (Uses/Level)      |       |
| 7E025B  | Weapon / Slot 5 (Item ID)      |       |
| 7E025C  | Weapon / Slot 5 (Uses/Level)      |       |
| 7E025D  | Weapon / Slot 6 (Item ID)      |       |
| 7E025E  | Weapon / Slot 6 (Uses/Level)      |       |
| 7E025F  | Weapon / Slot 7 (Item ID)|       |
| 7E0260  | Weapon / Slot 7 (Uses/Level)      |       |
| 7E0261  | Weapon / Slot 8 (Item ID)      |       |
| 7E0262  | Weapon / Slot 8 (Uses/Level)      |       |
| 7E0263  |       |       |
| 7E0264  |       |       |
| 7E0265  |       |       |
| 7E0266  | Defense (Status Screen)      |       |
| 7E0267  | Armor Weight      |       |
| 7E0268  | *Defense-related? (Changes with gear)      |       |
| 7E0269  |       |       |
| 7E026A  |       |       |
| 7E026B  |       |       |
| 7E026C  |       |       |
| 7E026D  |       |       |
| 7E026E  |       |       |
| 7E026F  |       |       |
| 7E0270  |       |       |
| 7E0271  |       |       |
| 7E0272  |       |       |
| 7E0273  |       |       |
| 7E0274  |       |       |
| 7E0275  |       |       |
| 7E0276  |       |       |
| 7E0277  |       |       |
| 7E0278  |       |       |
| 7E0279  |       |       |
| 7E027A  |       |       |
| 7E027B  |       |       |
| 7E027C  |       |       |
| 7E027D  |       |       |
| 7E027E  |       |       |
| 7E027F  |       |       |

## CHARACTER SLOT 6
; Partial pass: $7E:0080-$7E:009F and $7E:00BA-$7E:00C3 are listed; $7E:00A0-$7E:00B9 and $7E:00C4-$7E:00FF are not yet mapped.

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0280  | Name Glyph 1         |       |
| 7E0281  | Name Glyph 2         |       |
| 7E0282  | Name Glyph 3         |       |
| 7E0283  | Name Glyph 4         |       |
| 7E0284  | Name Glyph 5         |       |
| 7E0285  | Name Glyph 6         |       |
| 7E0286  | Name Glyph 7         |       |
| 7E0287  | Name Glyph 8         |       |
| 7E0288  |                      |       |
| 7E0289  |                      |       |
| 7E028A  | Character Selection  |       |
| 7E028B  | Sex/Dominant Hand    | (00: Male, Right / 40: Male, Left / 80: Female, Right / C0: Female, Left)      
| 7E028C  | Status Ailment       |       |
| 7E028D  | Status Ailment       |       |
| 7E028E  | Current HP (2nd Bit) |       |
| 7E028F  | Current HP (1st Bit) |       |
| 7E0290  | Max HP (2nd Bit)     |       |
| 7E0291  | Max HP (1st Bit)     |       |
| 7E0292  | Parents' Classes     | (1F+8M, 1F+8F, 2F+8M, 2F+8F, etc. / Bleeds into Male, Female, Right-handed, Left-handed, etc until FF)      |       |
| 7E0293  | ???? (highlighted in status screen)      |       |
| 7E0294  |       |       |
| 7E0295  |       |       |


### Base Stats
| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E0296  | Strength (Base)      |       |
| 7E0297  | Vitality (Base)      |       |
| 7E0298  | Dexterity (Base)     |       |
| 7E0299  | Agility (Base)       |       |
| 7E029A  | Intelligence (Base)  |       |
| 7E029B  | Willpower (Base)     |       |
| 7E029C  | Compassion (Base)    |       |
| 7E029D  | Charisma (Base)      |       |


### Modified Stats

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E029E  | Strength (Modified)  |       |
| 7E029F  | Vitality (Modified)  |       |
| 7E02A0  | Dexterity (Modified) |       |
| 7E02A1  | Agility (Modified)   |       |
| 7E02A2  | Intelligence (Modified)      |       |
| 7E02A3  | Willpower (Modified)      |       |
| 7E02A4  | Compassion (Modified)      |       |
| 7E02A5  | Charisma (Modified)      |       |


### Current MP

| Address | Function                    | Notes |
|---------|-----------------------------|-------|
| 7E02A6  | Fire magic level (current)    |       |
| 7E02A7  | Water magic level (current)   |       |
| 7E02A8  | Earth magic level (current)   |       |
| 7E02A9  | Wind magic level (current)    |       |
| 7E02AA  | Light magic level (current)   |       |
| 7E02AB  | Dark magic level (current)    | display-confirmed by a forced page (see below) |
| 7E02AC  | Evil magic level (current)    | display-confirmed by a forced page (see below) |       |
| 7E02AD  | Spirit magic level (current)  |       |
| 7E02AE  | Sorcery magic level (current) |       |
| 7E02AF  | Mirage magic level (current)  |       |


### Magic Levels

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E02B0  | Fire magic level (max)      |       |
| 7E02B1  | Water magic level (max)      |       |
| 7E02B2  | Earth magic level (max)      |       |
| 7E02B3  | Wind magic level (max)      |       |
| 7E02B4  | Light magic level (max)      |       |
| 7E02B5  | Dark magic level (max)      |       |
| 7E02B6  | Evil magic level (max)      |       |
| 7E02B7  | Spirit magic level (max)      |       |
| 7E02B8  | Sorcery magic level (max)      |       |
| 7E02B9  | Mirage magic level (max) | |


 ### Magic Spell Mastery

| Address | Function               | Notes |
|---------|------------------------|-------|
| 7E02BA  | Fire Spells Learned    | 00-FF |
| 7E02BB  | Water Spells Learned   | 00-FF |
| 7E02BC  | Earth Spells Learned   | 00-FF |
| 7E02BD  | Wind Spells Learned    | 00-FF |
| 7E02BE  | Light Spells Learned   | 00-FF |
| 7E02BF  | Dark Spells Learned    | 00-FF |
| 7E02C0  | Evil Spells Learned    | 00-FF |
| 7E02C1  | Spirit Spells Learned  | 00-FF |
| 7E02C2  | Sorcery Spells Learned | 00-FF |
| 7E02C3  | Mirage Spells Learned  | 00-FF |
| [*7E02C4*]  | *Unknown*


### Armor Slots

| Address | Function             | Notes |
|---------|----------------------|-------|
| 7E02C5  | Head Slot (Item ID)      |       |
| 7E02C6  | Head Slot (Off/On?)      |       |
| 7E02C7  | Body Slot (Item ID)      |       |
| 7E02C8  | Body Slot (Off/On?)      |       |
| 7E02C9  | Arms Slot (Item ID)      |       |
| 7E02CA  | Arms Slot (Off/On?)      |       |
| 7E02CB  | Feet Slot (Item ID)      |       |
| 7E02CC  | Feet Slot (Off/On/)      |       |
| 7E02CD  | Neck Slot (Item ID)      |       |
| 7E02CE  | Neck Slot (Off/On?)      |       |
| 7E02CF  | Ring Slot (Item ID)      |       |
| 7E02D0  | Ring Slot (Off/On?)      |       |
| 7E02D1  | Shield Slot (Item ID)      |       |
| 7E02D2  | Shield Slot (Off/On?)      |       |
| 7E02D3  | Weapon / Slot 1 (Item ID)      |       |
| 7E02D4  | Weapon / Slot 1 (Uses/Level)      |       |
| 7E02D5  | Weapon / Slot 2 (Item ID)      |       |
| 7E02D6  | Weapon / Slot 2 (Uses/Level)      |       |
| 7E02D7  | Weapon / Slot 3 (Item ID)      |       |
| 7E02D8  | Weapon / Slot 3 (Uses/Level)      |       |
| 7E02D9  | Weapon / Slot 4 (Item ID)      |       |
| 7E02DA  | Weapon / Slot 4 (Uses/Level)      |       |
| 7E02DB  | Weapon / Slot 5 (Item ID)      |       |
| 7E02DC  | Weapon / Slot 5 (Uses/Level)      |       |
| 7E02DD  | Weapon / Slot 6 (Item ID)      |       |
| 7E02DE  | Weapon / Slot 6 (Uses/Level)      |       |
| 7E02DF  | Weapon / Slot 7 (Item ID)|       |
| 7E02E0  | Weapon / Slot 7 (Uses/Level)      |       |
| 7E02E1  | Weapon / Slot 8 (Item ID)      |       |
| 7E02E2  | Weapon / Slot 8 (Uses/Level)      |       |
| 7E02E3  |       |       |
| 7E02E4  |       |       |
| 7E02E5  |       |       |
| 7E02E6  | Defense (Status Screen)      |       |
| 7E02E7  | Armor Weight      |       |
| 7E02E8  | *Defense-related? (Changes with gear)      |       |
| 7E02E9  |       |       |
| 7E02EA  |       |       |
| 7E02EB  |       |       |
| 7E02EC  |       |       |
| 7E02ED  |       |       |
| 7E02EE  |       |       |
| 7E02EF  |       |       |
| 7E02F0  |       |       |
| 7E02F1  |       |       |
| 7E02F2  |       |       |
| 7E02F3  |       |       |
| 7E02F4  |       |       |
| 7E02F5  |       |       |
| 7E02F6  |       |       |
| 7E02F7  |       |       |
| 7E02F8  |       |       |
| 7E02F9  |       |       |
| 7E02FA  |       |       |
| 7E02FB  |       |       |
| 7E02FC  |       |       |
| 7E02FD  |       |       |
| 7E02FE  |       |       |
| 7E02FF  |       |       |


## SHARED PARTY RESOURCES

### Various Functions

| Address | Function                | Notes |
|---------|-------------------------|-------|
| [*7E0300*] | *Unknown through:*   | [*7E0F21]* |
| 7E0F22  | Counts upward during the attract sequence and rolls over every 256 ticks | Stops at 44 04 |
| 7E0F23  | Counts upward during the attract sequence every 256 ticks | Stops at 44 04 |
| [*7E0F24*] | *Unknown through:*    | [*7E0FFF*] |
| 7E1000  | Formation cell 1 (current) | Observed; 3x3 grid position 0-8; $00:C0B0 copies low nibble from pending $7E:1687; $09:F44D reads by member; saved slot+0x800; RAM row party_formation_members_1_4 |
| 7E1001  | Formation cell 2 (current) | Observed; 3x3 grid position 0-8; $00:C0B0 copies pending $7E:1688; saved slot+0x801 |
| 7E1002  | Formation cell 3 (current) | Observed; 3x3 grid position 0-8; $00:C0B0 copies pending $7E:1689; saved slot+0x802 |
| 7E1003  | Formation cell 4 (current) | Observed; 3x3 grid position 0-8; $00:C0B0 copies pending $7E:168A; saved slot+0x803 |
| 7E1004  | Formation cell 5 (current) | Observed; 3x3 grid position 0-8; $00:C0B0 copies pending $7E:168B; saved slot+0x804; RAM row party_formation_members_5_6 |
| 7E1005  | Formation cell 6 (current) | Observed; 3x3 grid position 0-8; $00:C0B0 copies pending $7E:168C; saved slot+0x805 |
| 7E1006  | Gold (2nd Bit)
| 7E1007  | Gold (1st Bit)
| 7E1008  | Jewels
| 7E1009  | Field-map word low byte / map id | Observed; 16-bit LE word $1009-$100A; $01:801F reads to $15F0; saved slot+0x809; see RUNBOOK 5.26 |
| 7E100A  | Field-map word high byte / map kind | Observed; map kind/group; map handler $BAD6; saved slot+0x80A; see RUNBOOK 5.26 |
| 7E100B  | Left/Right Coordinates (X)
| 7E100C  | Up/Down Coordinates (Y)
| 7E100D  | Vehicle record 1 map word low  | Observed; horse record; 16-bit LE field-map word at +0..+1; $01:82B3 init, $01:846C/$846F and $01:BD85..$BD8E write; saved slot+0x80D; RAM row vehicle_record_1 |
| 7E100E  | Vehicle record 1 map word high | Observed; saved slot+0x80E |
| 7E100F  | Vehicle record 1 X              | Observed; $01:8472/$8475 writes X; saved slot+0x80F |
| 7E1010  | Vehicle record 1 Y              | Observed; saved slot+0x810 |
| 7E1011  | Vehicle record 2 map word low  | Observed; wagon record; same 4-byte layout as record 1; $01:82B3 init, $01:846C/$846F and $01:BD85..$BD8E write; saved slot+0x811; RAM row vehicle_record_2 |
| 7E1012  | Vehicle record 2 map word high | Observed; saved slot+0x812 |
| 7E1013  | Vehicle record 2 X              | Observed; saved slot+0x813 |
| 7E1014  | Vehicle record 2 Y              | Observed; saved slot+0x814 |
| 7E1015  | Vehicle record 3 map word low  | Observed; ship record; same 4-byte layout as record 1; $01:82B3 init, $01:846C/$846F and $01:BD85..$BD8E write; saved slot+0x815; RAM row vehicle_record_3 |
| 7E1016  | Vehicle record 3 map word high | Observed; saved slot+0x816 |
| 7E1017  | Vehicle record 3 X              | Observed; saved slot+0x817 |
| 7E1018  | Vehicle record 3 Y              | Observed; saved slot+0x818 |
| 7E1019  | Vehicle record 4 map word low  | Observed; Lady Luck record; same 4-byte layout as record 1; $01:82B3 init, $01:846C/$846F and $01:BD85..$BD8E write; saved slot+0x819; RAM row vehicle_record_4 |
| 7E101A  | Vehicle record 4 map word high | Observed; saved slot+0x81A |
| 7E101B  | Vehicle record 4 X              | Observed; saved slot+0x81B |
| 7E101C  | Vehicle record 4 Y              | Observed; saved slot+0x81C |

### Item List

| Address | Function                | Notes |
|---------|-------------------------|-------|
| 7E101D  | Item Slot 1 (ID)        |
| 7E101E  | Item Slot 1 (Quantity)  |
| 7E101F  | Item Slot 2 (ID)        |
| 7E1020  | Item Slot 2 (Quantity)  |
| 7E1021  | Item Slot 3 (ID)        |
| 7E1022  | Item Slot 3 (Quantity)  |
| 7E1023  | Item Slot 4 (ID)        |
| 7E1024  | Item Slot 4 (Quantity)  |
| 7E1025  | Item Slot 5 (ID)        |
| 7E1026  | Item Slot 5 (Quantity)  |
| 7E1027  | Item Slot 6 (ID)        |
| 7E1028  | Item Slot 6 (Quantity)  |
| 7E1029  | Item Slot 7 (ID)        |
| 7E102A  | Item Slot 7 (Quantity)  |
| 7E102B  | Item Slot 8 (ID)        |
| 7E102C  | Item Slot 8 (Quantity)  |
| 7E102D  | Item Slot 9 (ID)        |
| 7E102E  | Item Slot 9 (Quantity)  |
| 7E102F  | Item Slot 10 (ID)       |
| 7E1030  | Item Slot 10 (Quantity) |
| 7E1031  | Item Slot 11 (ID)       |
| 7E1032  | Item Slot 11 (Quantity) |
| 7E1033  | Item Slot 12 (ID)       |
| 7E1034  | Item Slot 12 (Quantity) |
| 7E1035  | Item Slot 13 (ID)       |
| 7E1036  | Item Slot 13 (Quantity) |
| 7E1037  | Item Slot 14 (ID)       |
| 7E1038  | Item Slot 14 (Quantity) |
| 7E1039  | Item Slot 15 (ID)       |
| 7E103A  | Item Slot 15 (Quantity) |
| 7E103B  | Item Slot 16 (ID)       |
| 7E103C  | Item Slot 16 (Quantity) |
| 7E103D  | Item Slot 17 (ID)       |
| 7E103E  | Item Slot 17 (Quantity) |
| 7E103F  | Item Slot 18 (ID)       |
| 7E1040  | Item Slot 18 (Quantity) |
| 7E1041  | Item Slot 19 (ID)       |
| 7E1042  | Item Slot 19 (Quantity) |
| 7E1043  | Item Slot 20 (ID)       |
| 7E1044  | Item Slot 20 (Quantity) |
| 7E1045  | Item Slot 21 (ID)       |
| 7E1046  | Item Slot 21 (Quantity) |
| 7E1047  | Item Slot 22 (ID)       |
| 7E1048  | Item Slot 22 (Quantity) |
| 7E1049  | Item Slot 23 (ID)       |
| 7E104A  | Item Slot 23 (Quantity) |
| 7E104B  | Item Slot 24 (ID)       |
| 7E104C  | Item Slot 24 (Quantity) |
| 7E104D  | Item Slot 25 (ID)       |
| 7E104E  | Item Slot 25 (Quantity) |
| 7E104F  | Item Slot 26 (ID)       |
| 7E1050  | Item Slot 26 (Quantity) |
| 7E1051  | Item Slot 27 (ID)       |
| 7E1052  | Item Slot 27 (Quantity) |
| 7E1053  | Item Slot 28 (ID)       |
| 7E1054  | Item Slot 28 (Quantity) |
| 7E1055  | Item Slot 29 (ID)       |
| 7E1056  | Item Slot 29 (Quantity) |
| 7E1057  | Item Slot 30 (ID)       |
| 7E1058  | Item Slot 30 (Quantity) |
| 7E1059  | Item Slot 31 (ID)       |
| 7E105A  | Item Slot 31 (Quantity) |
| 7E105B  | Item Slot 32 (ID)       |
| 7E105C  | Item Slot 32 (Quantity) |
| 7E105D  | Item Slot 33 (ID)       |
| 7E105E  | Item Slot 33 (Quantity) |
| 7E105F  | Item Slot 34 (ID)       |
| 7E1060  | Item Slot 34 (Quantity) |
| 7E1061  | Item Slot 35 (ID)       |
| 7E1062  | Item Slot 35 (Quantity) |
| 7E1063  | Item Slot 36 (ID)       |
| 7E1064  | Item Slot 36 (Quantity) |
| 7E1065  | Item Slot 37 (ID)       |
| 7E1066  | Item Slot 37 (Quantity) |
| 7E1067  | Item Slot 38 (ID)       |
| 7E1068  | Item Slot 38 (Quantity) |
| 7E1069  | Item Slot 39 (ID)       |
| 7E106A  | Item Slot 39 (Quantity) |
| 7E106B  | Item Slot 40 (ID)       |
| 7E106C  | Item Slot 40 (Quantity) |
| 7E106D  | Item Slot 41 (ID)       |
| 7E106E  | Item Slot 41 (Quantity) |
| 7E106F  | Item Slot 42 (ID)       |
| 7E1071  | Item Slot 42 (Quantity) |
| 7E1072  | Item Slot 43 (ID)       |
| 7E1073  | Item Slot 43 (Quantity) |
| 7E1074  | Item Slot 44 (ID)       |
| 7E1075  | Item Slot 44 (Quantity) |
| 7E1076  | Item Slot 45 (ID)       |
| 7E1077  | Item Slot 45 (Quantity) |
| 7E1078  | Item Slot 46 (ID)       |
| 7E1079  | Item Slot 46 (Quantity) |
| 7E107A  | Item Slot 47 (ID)       |
| 7E107B  | Item Slot 47 (Quantity) |
| 7E107C  | Item Slot 48 (ID)       |
| 7E107D  | Item Slot 48 (Quantity) |
| 7E107E  | Item Slot 49 (ID)       |
| 7E107F  | Item Slot 49 (Quantity) |
| 7E1081  | Item Slot 50 (ID)       |
| 7E1082  | Item Slot 50 (Quantity) |
| 7E1083  | Item Slot 51 (ID)       |
| 7E1084  | Item Slot 51 (Quantity) |
| 7E1085  | Item Slot 52 (ID)       |
| 7E1086  | Item Slot 52 (Quantity) |
| 7E1087  | Item Slot 53 (ID)       |
| 7E1088  | Item Slot 53 (Quantity) |
| 7E1089  | Item Slot 54 (ID)       |
| 7E108A  | Item Slot 54 (Quantity) |
| 7E108B  | Item Slot 55 (ID)       |
| 7E108C  | Item Slot 55 (Quantity) |
| 7E108D  | Item Slot 56 (ID)       |
| 7E108E  | Item Slot 56 (Quantity) |
| 7E108F  | Item Slot 57 (ID)       |
| 7E1090  | Item Slot 57 (Quantity) |
| 7E1091  | Item Slot 58 (ID)       |
| 7E1092  | Item Slot 58 (Quantity) |
| 7E1093  | Item Slot 59 (ID)       |
| 7E1094  | Item Slot 59 (Quantity) |
| 7E1095  | Item Slot 60 (ID)       |
| 7E1096  | Item Slot 60 (Quantity) |
| 7E1097  | Item Slot 61 (ID)       |
| 7E1098  | Item Slot 61 (Quantity) |
| [*7E1099*] | *Unknown through:* | [*7E109C*] |


### Map Unlock Data

| Address | Function                 | Notes                        |
|---------|--------------------------|------------------------------|
| 7E109D  | Map Unlocks              | 1F: Unlock Safe Entries Only |
| 7E109E  | Map Unlocks              | FF: Unlock Safe Entries Only |
| 7E109F  | Frontier Map Entries     | FF: Unlock Safe Entries Only |
| 7E10A0  | Kjaraht Map Entries      | 37: Unlock Safe Entries Only |
| 7E10A1  | Knights Dominion Entries | EF: Unlock Safe Entries Only |
| 7E10A2  | North Rosalia Entries    | 7F: Unlock Safe Entries Only |
| 7E10A3  | South Rosalia Entries    | 1F: Unlock Safe Entries Only |
| 7E10A4  | East Bafal Entries       | FF: Unlock Safe Entries Only |
| 7E10A5  | West Bafal Entries       | 1F: Unlock Safe Entries Only |
| 7E10A6  | Coral Sea Entries        | 1F: Unlock Safe Entries Only |
| 7E10A7  | Walon Isle Entries       | 6F: Unlock Safe Entries Only |
| 7E10A8  | Ligau Isle Entries       | F0: Unlock Safe Entries Only |
| [*7E10A9*] | *Unknown through:*        | [*7E10FB*] |


### System, Etc.

| Address | Function                 | Notes                        |
|---------|--------------------------|------------------------------|
| 7E10FC  | Vehicle                  | 00 walk, 01 horse, 02 wagon, 03 ship, 04 Lady Luck; selects record at $7E:100D + (vehicle-1)*4 |
| [*7E10FD*]  | *Unknown through:*         | [*7E1121*] |
| 7E1122  | Message Speed            | (00 = Fastest / 0F = Slowest, I think)
| [*7E1123*]  | *Unknown through:*         | [*7E1124]* |
| 7E1125  | Battle Count | (0 resets the event clock; 961 unlocks the endgame)
| 7E1126  | Battle Count | (0 resets the event clock; 961 unlocks the endgame)
| [*7E1127*] | *Unknown through:* | [*7E1686]* |
| 7E1687  | Character 1 New Position | 80-88 for grid squares |
| 7E1688  | Character 2 New Position | 80-88 for grid squares |
| 7E1689  | Character 3 New Position | 80-88 for grid squares |
| 7E168A  | Character 4 New Position | 80-88 for grid squares |
| 7E168B  | Character 5 New Position | 80-88 for grid squares |
| 7E168C  | Character 6 New Position | 80-88 for grid squares |

### Scratch Data (Do not Consider Settled Fact)

; Magic-screen evidence (EN, late-game Save 3, 2026-12-13). The character Magic
; page prints "Element  <+$26+2i>/<+$30+2i>" and opens a page only for elements
; whose +$3A..+$43 mask is nonzero. Display matches: Fire (Barbara 99/99),
; Water (Guella Ha 51/51, Claudia 99/99), Earth (Aisha 99/99), Wind (Guella Ha
; 50/50), Light (Guella Ha 15/15, Sif 10/10, Claudia 25/25, Aisha 66/66),
; Spirit (Guella Ha 30/30, Sif 15/15, Claudia 30/30, Aisha 37/37), Sorcery
; (Sif 99/99) and Mirage (Claudia 99/99).
; Dark and Evil never open in a normal save because every party member reads 00
; in the +$3F/+$40 masks. Writing the mask and the pair on Barbara's record 5
; forced both pages: +$2B/+$35 = 0B/0B printed "Dark 11/11", +$2B = 2A printed
; "Dark 42/11", +$2C/+$36 = 16/16 printed "Evil 22/22" and 0B/16 printed
; "Evil 11/22". Each page listed its school's eight spells, and the spell
; numbers scaled with the current level, so that column is computed.
; The left number is the +$26 row and the right number is the +$30 row: with
; +$26/+$30 = 2A/07, Barbara's page printed "Fire 42/ 7" after a reopen.
; The display caps a stored 64 (100) and printed 99/99.
; The older "Current MP" / "Max MP" labels here were guesses and are withdrawn

; Learned-spell masks (record +$3A..+$43; 00 = none, FF = all). Bit i (01 = bit 0) is the
; element's i-th spell in ascending list order, so 01 = first spell and 80 = eighth; tested
; on Fire (Hellfire through Incinerate), Evil (Poison Gas / Death Hand) and Water (07 =
; Healing Water, Strength Water, Rain Call). A page also needs a nonzero max level at +$30..+$39.
| 7E00BA  | Fire Spells Learned (00 = None / FF = All)
| 7E00BB  | Water Spells Learned (00 = None / FF = All)
| 7E00BC  | Earth Spells Learned (00 = None / FF = All)
| 7E00BD  | Wind Spells Learned (00 = None / FF = All)
| 7E00BE  | Light Spells Learned (00 = None / FF = All)
| 7E00BF  | Dark Spells Learned (00 = None / FF = All)
| 7E00C0  | Evil Spells Learned (00 = None / FF = All)
| 7E00C1  | Spirit Spells Learned (00 = None / FF = All)
| 7E00C2  | Sorcery Spells Learned (00 = None / FF = All)
| 7E00C3  | Mirage Spells Learned (00 = None / FF = All)

| 7E1614  | Character Selection (Works on Different Menus?)
         Sound (00 = Stereo / 01 = Mono)
	(Definitely seems variable)

