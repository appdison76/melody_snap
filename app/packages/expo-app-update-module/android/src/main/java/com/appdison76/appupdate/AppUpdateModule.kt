package com.appdison76.appupdate

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import com.google.android.gms.tasks.Task
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Play 인앱 업데이트. Play에서 설치한 앱에서만 동작하고, 그 밖에는 "없음"으로 답한다. */
class AppUpdateModule : Module() {
  private var manager: AppUpdateManager? = null

  private fun manager(): AppUpdateManager {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    return manager ?: AppUpdateManagerFactory.create(context).also { manager = it }
  }

  override fun definition() = ModuleDefinition {
    Name("AppUpdate")

    /** 전체 화면 업데이트를 띄운다. 결과: ok, canceled, failed, unavailable */
    AsyncFunction("startImmediate") Coroutine { ->
      val activity = appContext.currentActivity ?: return@Coroutine "unavailable"
      val info = runCatching { manager().appUpdateInfo.awaitResult() }.getOrNull()
        ?: return@Coroutine "unavailable"
      val availability = info.updateAvailability()
      val canStart = (availability == UpdateAvailability.UPDATE_AVAILABLE ||
        availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS) &&
        info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)
      if (!canStart) return@Coroutine "unavailable"
      val code = runCatching {
        withContext(Dispatchers.Main) {
          manager().startUpdateFlow(info, activity, AppUpdateOptions.defaultOptions(AppUpdateType.IMMEDIATE))
        }.awaitResult()
      }.getOrNull() ?: return@Coroutine "failed"
      when (code) {
        Activity.RESULT_OK -> "ok"
        Activity.RESULT_CANCELED -> "canceled"
        else -> "failed"
      }
    }

    /** Play 스토어 앱의 이 앱 페이지. market:// 만 쓰면 원스토어·갤럭시 스토어까지 고르는 창이 뜬다. */
    Function("openStorePage") {
      val context = appContext.currentActivity ?: appContext.reactContext ?: return@Function false
      val pkg = context.packageName
      val play = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")).setPackage("com.android.vending")
      val web = Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$pkg"))
      for (intent in listOf(play, web)) {
        if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
          context.startActivity(intent)
          return@Function true
        } catch (_: ActivityNotFoundException) {
        }
      }
      false
    }
  }
}

private suspend fun <T> Task<T>.awaitResult(): T = suspendCancellableCoroutine { cont ->
  addOnSuccessListener { cont.resume(it) }
  addOnFailureListener { cont.resumeWithException(it) }
}
