package com.ham2k.polo

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.react.modules.network.CustomClientBuilder
import com.facebook.react.modules.network.NetworkingModule

import cl.json.ShareApplication

import java.util.concurrent.TimeUnit

class MainApplication : Application(), ReactApplication, ShareApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        }
    )
  }

  override fun getFileProviderAuthority(): String = "$packageName.provider"

  override fun onCreate() {
    super.onCreate()

    // React Native sets no network timeouts, so an HTTP/2 connection that dies silently is kept, and
    // every later request to that host fails on it until the app restarts. An unanswered ping closes
    // it. Two pings fit between spot refreshes, so at most one refresh is lost.
    NetworkingModule.setCustomClientBuilder(CustomClientBuilder { builder ->
      builder.pingInterval(20, TimeUnit.SECONDS)
    })

    loadReactNative(this)
  }
}
