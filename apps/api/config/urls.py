from django.contrib import admin
from django.urls import path
from drf_spectacular.views import SpectacularAPIView
from rest_framework.permissions import IsAdminUser
from core.views import CsrfView, LoginView, LogoutView, RefreshView, MeView, PropertyView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/auth/csrf/", CsrfView.as_view()),
    path("api/v1/auth/login/", LoginView.as_view()),
    path("api/v1/auth/refresh/", RefreshView.as_view()),
    path("api/v1/auth/logout/", LogoutView.as_view()),
    path("api/v1/me/", MeView.as_view()),
    path("api/v1/properties/<uuid:property_id>/", PropertyView.as_view()),
    path("api/v1/schema/", SpectacularAPIView.as_view(permission_classes=[IsAdminUser])),
]
