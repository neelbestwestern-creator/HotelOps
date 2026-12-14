from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import User

admin.site.register(User, UserAdmin)
# Membership and audit writes go through application services, not unrestricted admin edits.
