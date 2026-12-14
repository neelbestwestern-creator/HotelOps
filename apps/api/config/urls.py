from django.contrib import admin
from django.urls import path, include
from drf_spectacular.views import SpectacularAPIView
from rest_framework.permissions import IsAdminUser
from core.views import CsrfView, LoginView, LogoutView, RefreshView, MeView, PropertyView
from core.team import TeamListView, TeamDetailView, TeamActionView, PasswordView, AuditView
from core.team import ExistingAssignmentView, ProfileView

urlpatterns = [
    path("api/v1/properties/<uuid:property_id>/", include("operations.urls")),
    path("admin/", admin.site.urls),
    path("api/v1/auth/csrf/", CsrfView.as_view()),
    path("api/v1/auth/login/", LoginView.as_view()),
    path("api/v1/auth/refresh/", RefreshView.as_view()),
    path("api/v1/auth/logout/", LogoutView.as_view()),
    path("api/v1/me/", MeView.as_view()),
    path("api/v1/auth/password/", PasswordView.as_view()),
    path("api/v1/properties/<uuid:property_id>/team/", TeamListView.as_view()),
    path("api/v1/properties/<uuid:property_id>/team/assign-existing/", ExistingAssignmentView.as_view()),
    path("api/v1/properties/<uuid:property_id>/team/<int:pk>/profile/", ProfileView.as_view()),
    path("api/v1/properties/<uuid:property_id>/team/<int:pk>/", TeamDetailView.as_view()),
    path("api/v1/properties/<uuid:property_id>/team/<int:pk>/action/", TeamActionView.as_view()),
    path("api/v1/properties/<uuid:property_id>/audit/", AuditView.as_view()),
    path("api/v1/properties/<uuid:property_id>/", PropertyView.as_view()),
    path("api/v1/schema/", SpectacularAPIView.as_view(permission_classes=[IsAdminUser])),
]
