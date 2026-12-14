import hashlib
import uuid
from io import BytesIO
import warnings
import clamd
from PIL import Image, UnidentifiedImageError
from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from rest_framework.exceptions import APIException, ValidationError
from .models import Evidence


class EvidenceUnavailable(APIException):
    status_code = 503
    default_detail = "Private storage or malware scanning is unavailable. No evidence was accepted."


def scan(data):
    try:
        result = clamd.ClamdNetworkSocket(host=settings.CLAMD_HOST, port=settings.CLAMD_PORT, timeout=10).instream(
            BytesIO(data)
        )
    except Exception as exc:
        raise EvidenceUnavailable() from exc
    if not result or any(value[0] != "OK" for value in result.values()):
        raise ValidationError("The upload did not pass malware scanning.")


def save_photo(file, user, prop, assignment=None, item_key=""):
    if file.size > 5 * 1024 * 1024:
        raise ValidationError("Photos must be no larger than 5 MB.")
    raw = file.read()
    scan(raw)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw)) as picture:
                if picture.format not in ["JPEG", "PNG"] or picture.width * picture.height > 20_000_000:
                    raise ValidationError("Use a JPEG or PNG photo under 20 megapixels.")
                picture.load()
                output = BytesIO()
                # Re-encode without metadata, scripts or ancillary payloads.
                picture.convert("RGB").save(output, format="JPEG", quality=90)
                data = output.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValidationError("The file is not a valid photo.") from exc
    key = f"evidence/{prop.company_id}/{prop.pk}/{uuid.uuid4()}.jpg"
    try:
        key = default_storage.save(key, ContentFile(data))
    except Exception as exc:
        raise EvidenceUnavailable() from exc
    try:
        return Evidence.objects.create(
            property=prop,
            assignment=assignment,
            item_key=item_key,
            uploaded_by=user,
            storage_key=key,
            mime_type="image/jpeg",
            size=len(data),
            sha256=hashlib.sha256(data).hexdigest(),
        )
    except Exception:
        default_storage.delete(key)
        raise
