
from django.db import migrations, models

HOLD_SECONDS = 20


def hold_lock(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        with schema_editor.connection.cursor() as cursor:
            cursor.execute("SELECT pg_sleep(%s)", [HOLD_SECONDS])


class Migration(migrations.Migration):
    atomic = True

    dependencies = [
        ('dishbook', '0007_cookbook_groups'),
    ]

    operations = [
        migrations.AlterField(
            model_name='recipe',
            name='serves',
            field=models.BigIntegerField(default=1),
        ),
        migrations.RunPython(hold_lock, migrations.RunPython.noop),
    ]
