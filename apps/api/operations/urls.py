from django.urls import path
from .checklists import (
    TemplateListView,
    TemplatePublishView,
    AssignmentListView,
    AssignmentDetailView,
    SubmitView,
    ReviewView,
    WaiverView,
    HistoryView,
    PhotoView,
    EvidenceDownloadView,
    HandoverView,
    ResolveHandoverView,
    ParticipantsView,
    SummaryView,
)

urlpatterns = [
    path("templates/", TemplateListView.as_view()),
    path("templates/<int:pk>/publish/", TemplatePublishView.as_view()),
    path("checklists/", AssignmentListView.as_view()),
    path("checklists/<int:pk>/", AssignmentDetailView.as_view()),
    path("checklists/<int:pk>/submit/", SubmitView.as_view()),
    path("checklists/<int:pk>/review/", ReviewView.as_view()),
    path("checklists/<int:pk>/waive/", WaiverView.as_view()),
    path("checklists/<int:pk>/history/", HistoryView.as_view()),
    path("checklists/<int:pk>/photos/", PhotoView.as_view()),
    path("evidence/<uuid:evidence_id>/", EvidenceDownloadView.as_view()),
    path("handover/", HandoverView.as_view()),
    path("handover/<int:pk>/resolve/", ResolveHandoverView.as_view()),
    path("participants/", ParticipantsView.as_view()),
    path("summary/", SummaryView.as_view()),
]
