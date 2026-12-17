"""Generic draft prompts. Site-approved food safety and equipment policies prevail."""

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView
from core.permissions import membership_for
from core.team import log
from .checklists import TemplateOutput
from .models import TemplateVersion

STARTERS = {
    "breakfast": [
        (
            "Check handover, staffing and approved service schedule.",
            "Revisa el relevo, el personal y el horario aprobado.",
        ),
        (
            "Record food and holding temperatures against posted approved limits; report any exception.",
            "Registra temperaturas de alimentos y conservación según límites aprobados; informa excepciones.",
        ),
        (
            "Verify dates, storage, allergen information and separation to prevent cross-contamination.",
            "Verifica fechas, almacenamiento, alérgenos y separación para evitar contaminación cruzada.",
        ),
        (
            "Count breakfast stock and record shortages or waste with reasons.",
            "Cuenta existencias del desayuno y registra faltantes o desperdicios con motivo.",
        ),
        (
            "Inspect buffet presentation, utensils and guest areas throughout service.",
            "Inspecciona presentación, utensilios y áreas de huéspedes durante el servicio.",
        ),
        (
            "Clean and sanitize food-contact surfaces using the approved procedure.",
            "Limpia y desinfecta superficies de alimentos según el procedimiento aprobado.",
        ),
        (
            "Check equipment; report faults and isolate unsafe equipment under site policy.",
            "Revisa equipos; informa fallas y aísla equipos inseguros según la política del hotel.",
        ),
        (
            "Complete closing storage/disposal, sanitation and the next-shift handover.",
            "Completa almacenamiento o descarte, limpieza y relevo del siguiente turno.",
        ),
    ],
    "laundry": [
        (
            "Review handover and prioritize room and breakfast linen needs.",
            "Revisa el relevo y prioriza necesidades de ropa de habitaciones y desayuno.",
        ),
        (
            "Separate clean, soiled and damaged linen using approved handling and protective equipment.",
            "Separa ropa limpia, sucia y dañada con manejo y protección aprobados.",
        ),
        (
            "Check equipment, guards, lint filters and posted operating instructions before use.",
            "Revisa equipos, protecciones, filtros de pelusa e instrucciones antes del uso.",
        ),
        (
            "Record wash/dry loads and verify the approved cycle and chemical instructions.",
            "Registra cargas y verifica el ciclo e instrucciones de químicos aprobados.",
        ),
        (
            "Inspect clean linen for stains or damage and record rewash or removal.",
            "Inspecciona manchas o daños y registra relavado o retiro.",
        ),
        (
            "Count clean, soiled and damaged stock by storage/cart location in Linen inventory.",
            "Cuenta ropa limpia, sucia y dañada por almacén o carro en el inventario.",
        ),
        (
            "Restock carts, sanitize work areas and report equipment or stock issues.",
            "Repón carros, limpia áreas de trabajo e informa problemas de equipo o existencias.",
        ),
        (
            "Complete the next-shift handover with outstanding loads and shortages.",
            "Completa el relevo con cargas pendientes y faltantes.",
        ),
    ],
}


class StarterDraftView(APIView):
    @extend_schema(request=None, responses={201: TemplateOutput(many=True)})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        type(member.property).objects.select_for_update().get(pk=property_id)
        rows = []
        for department, tasks in STARTERS.items():
            row, created = TemplateVersion.objects.get_or_create(
                property=member.property,
                key=f"starter-{department}",
                version=1,
                defaults={
                    "title_en": f"{department.title()} — review before publication",
                    "title_es": f"{'Desayuno' if department == 'breakfast' else 'Lavandería'} — revisar antes de publicar",
                    "department": department,
                    "shift": "AM",
                    "weekdays": list(range(7)),
                    "items": [
                        {
                            "key": f"task-{index + 1}",
                            "label_en": en,
                            "label_es": es,
                            "photo_required": False,
                            "inventory_required": False,
                        }
                        for index, (en, es) in enumerate(tasks)
                    ],
                },
            )
            if created:
                log(request.user, member.property, "checklist.starter_created", row.pk)
            rows.append(row)
        return Response(TemplateOutput(rows, many=True).data, status=201)


class QualityStarterView(APIView):
    @extend_schema(request=None, responses={201: TemplateOutput})
    @transaction.atomic
    def post(self, request, property_id):
        member = membership_for(request.user, property_id, "manage_team")
        type(member.property).objects.select_for_update().get(pk=property_id)
        tasks = [
            (
                "Public areas",
                "Áreas públicas",
                "Check lobby cleanliness and presentation.",
                "Revise la limpieza y presentación del vestíbulo.",
            ),
            (
                "Public areas",
                "Áreas públicas",
                "Check lighting and report damaged fixtures.",
                "Revise la iluminación e informe daños.",
            ),
            (
                "Guest readiness",
                "Preparación para huéspedes",
                "Inspect a ready room against the approved property standard.",
                "Inspeccione una habitación lista según la norma aprobada del hotel.",
            ),
            (
                "Guest readiness",
                "Preparación para huéspedes",
                "Check public restrooms for cleanliness and supplies.",
                "Revise la limpieza y los suministros de los baños públicos.",
            ),
            (
                "Safety observations",
                "Observaciones de seguridad",
                "Observe exit routes for obstructions; escalate hazards under site policy.",
                "Observe las rutas de salida y comunique obstrucciones según la política del hotel.",
            ),
            (
                "Follow-up",
                "Seguimiento",
                "Review unresolved operational defects and record required follow-up.",
                "Revise defectos operativos pendientes y registre el seguimiento necesario.",
            ),
        ]
        row, created = TemplateVersion.objects.get_or_create(
            property=member.property,
            key="starter-quality-walk",
            version=1,
            defaults={
                "title_en": "Property quality walk — review before publication",
                "title_es": "Recorrido de calidad — revisar antes de publicar",
                "kind": "quality_walk",
                "department": "front_desk",
                "shift": "AM",
                "weekdays": list(range(7)),
                "items": [
                    {
                        "key": f"walk-{index + 1}",
                        "section_en": section_en,
                        "section_es": section_es,
                        "label_en": en,
                        "label_es": es,
                        "photo_required": False,
                        "inventory_required": False,
                    }
                    for index, (section_en, section_es, en, es) in enumerate(tasks)
                ],
            },
        )
        if created:
            log(request.user, member.property, "quality.starter_created", row.pk)
        return Response(TemplateOutput(row).data, status=201 if created else 200)
