package com.colofabrix.scala.beesight.output.explorer

import io.circe.Json
import java.io.{ ByteArrayInputStream, ByteArrayOutputStream }
import java.math.MathContext
import java.nio.charset.StandardCharsets
import java.util.Base64
import java.util.zip.{ GZIPInputStream, GZIPOutputStream }

/**
 * Prepares the ECharts option for embedding in the page: rounded numbers, compressed and base64 encoded.
 */
private[explorer] object OptionEncoder {

  def roundNumbers(json: Json): Json =
    json.asNumber match
      case Some(number) =>
        val value = number.toDouble
        Json.fromDoubleOrNull(BigDecimal(value, new MathContext(6)).toDouble)
      case None =>
        json
          .asArray
          .map(arr => Json.fromValues(arr.map(roundNumbers)))
          .orElse(json.asObject.map(obj => roundObject(obj.toList)))
          .getOrElse(json)

  def gzipBase64(text: String): String =
    val buffer = new ByteArrayOutputStream()
    val gzip   = new GZIPOutputStream(buffer)
    gzip.write(text.getBytes(StandardCharsets.UTF_8))
    gzip.close()

    val encoded =
      Base64
        .getEncoder
        .encodeToString(buffer.toByteArray)
    encoded

  def gunzipBase64(encoded: String): String =
    val bytes =
      Base64
        .getDecoder
        .decode(encoded)
    val gzip = new GZIPInputStream(new ByteArrayInputStream(bytes))

    val out =
      Iterator
        .continually(gzip.read)
        .takeWhile(_ != -1)
        .map(_.toByte)
        .toArray

    new String(out, StandardCharsets.UTF_8)

  private def roundObject(fields: List[(String, Json)]): Json =
    val rounded =
      fields.map { case (key, value) =>
        key -> roundNumbers(value)
      }
    Json.fromFields(rounded)
}
